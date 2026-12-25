# 系统级调用方式研究

目标：从第三方 Quick Settings Tile 唤起「系统当前默认数字助理」，不硬编码包名，不打开普通 App 主页，不使用 Root 或隐藏 API。

## 结论

第三方应用能做到的最贴近系统原生手势的公开 API 是 **`Activity.showAssist(Bundle)`（API 23+）**，不是 `Intent.ACTION_ASSIST`。

AOSP 系统手势的真实调用链：

```
PhoneWindowManager.launchAssistAction(...)
  → SearchManager.launchAssist(...)
  → SearchManagerService.launchAssist(...)
  → StatusBarManagerInternal.startAssist(...)
  → CommandQueue.startAssist(...)
  → AssistManager.startAssist(...)
      ├─ 服务型默认助理: AssistUtils.showSessionForActiveService(
      │    args, SHOW_SOURCE_ASSIST_GESTURE, ...)
      └─ Activity 型默认助理: ACTION_ASSIST + setComponent(assistComponent)
```

`AssistManager` 从 `Settings.Secure.ASSISTANT` 读取当前默认助理组件；该值由 Android 10+ 的 `RoleManager.ROLE_ASSISTANT` 角色间接同步。服务型默认助理会进入 `VoiceInteractionManagerService.showSessionForActiveService()`，系统自动加上 `SHOW_WITH_ASSIST | SHOW_WITH_SCREENSHOT`，最终显示当前 `VoiceInteractionService` 的 `VoiceInteractionSession.onShow()`。这条链是 `@hide`/隐藏 Binder 服务且受 `ACCESS_VOICE_INTERACTION_SERVICE`（signature）保护，第三方应用不能直接复刻 `SHOW_SOURCE_ASSIST_GESTURE` 与 SystemUI 的 invocation effect。

公开 API `Activity.showAssist(Bundle)` 的调用链：

```
Activity.showAssist(args)
  → ActivityClientController.showAssistFromActivity(token, args)
      // 校验调用者必须是当前 top、nowVisible 的 Activity
  → AssistUtils.showSessionForActiveService(
        args, SHOW_SOURCE_APPLICATION, attributionTag, null, token)
  → VoiceInteractionManagerService.showSessionForActiveService(...)
      // 自动加 SHOW_WITH_ASSIST | SHOW_WITH_SCREENSHOT
  → VoiceInteractionManagerServiceImpl.showSessionLocked(...)
  → VoiceInteractionSessionConnection.showLocked(...)
  → VoiceInteractionSession.onShow(args, flags)
```

也就是说，前台第三方 Activity 可以让系统显示「当前默认助理的真实语音交互会话」，并携带 assist 数据/屏幕上下文；与系统手势的区别仅在来源标志（`SHOW_SOURCE_APPLICATION=8` vs `SHOW_SOURCE_ASSIST_GESTURE=4`）、`invocation_type` 和 SystemUI 专属过渡动画/特效。平台没有公开 API 能伪造系统手势来源，这是合理且刻意的安全边界。

## 各候选接口评估

| 接口 | 公开性 / API level | 实际效果 | 结论 |
| --- | --- | --- | --- |
| `Activity.showAssist(Bundle)` | 公开，23+ | 当前活动 `VoiceInteractionService` 的真实 `VoiceInteractionSession`，带 assist + 截图上下文 | **首选** |
| `Activity.startLocalVoiceInteraction(Bundle)` | 公开，24+ | 也显示当前活动服务的 `VoiceInteractionSession`，来源 `SHOW_SOURCE_ACTIVITY=16`，无 assist/截图上下文，且绑定到调用 Activity 生命周期 | 兼容回退 |
| `Intent.ACTION_ASSIST` | 公开，16+ | 普通隐式 Activity Intent；AOSP 系统 UI 会显式 `setComponent(assistComponent)` 后才启动 | 仅作最后回退 |
| `Intent.ACTION_VOICE_COMMAND` | 公开 | 旧式语音命令 Intent，不保证命中当前默认助理 | 不采用 |
| `VoiceInteractionService.showSession()` | 公开方法，23+ | 仅「当前 active VoiceInteractionService 自身」可以调用；第三方调用触发 `SecurityException` | 不可用 |
| `RoleManager.ROLE_ASSISTANT` | 常量公开，29+ | 角色值；`getRoleHolders()` 是 `@hide @SystemApi`，公开 API 只有 `isRoleHeld/isRoleAvailable/createRequestRoleIntent` | 用于理解系统选择，不用于硬编码 |
| `Settings.Secure.ASSISTANT` | 字段 `@hide`，字符串可读 | 系统当前默认助理组件；OEM 可能不同步 | 仅用于收窄 `ACTION_ASSIST` 到当前默认包 |
| `KEYCODE_ASSIST` | 常量公开 | `KeyEvent` 明确「Not delivered to applications」，由 `PhoneWindowManager` 拦截；注入需要 signature 权限 | 不可用 |
| `AssistUtils.showSessionForActiveService()` / `IVoiceInteractionManagerService` | 隐藏 | 系统 UI 专用，需要 `ACCESS_VOICE_INTERACTION_SERVICE` | 不可用 |

### 为什么不能只发一个未限定的 `ACTION_ASSIST`

在 AOSP 中，`ACTION_ASSIST` 没有特殊系统拦截；对普通应用而言它就是隐式 Intent。实验设备的 `cmd package query-activities -a android.intent.action.ASSIST` 返回 6 个不同 App 的 assist Activity，默认解析结果甚至是厂商 ResolverActivity。未限定包名可能打开选择器或错误助理。因此回退逻辑先从系统当前默认组件派生包名，再 `setPackage()` 与 `resolveActivity()`，只启动该包内注册的 assist 入口。

### Assistant Role 与两种助理形态

`roles.xml` 规定 `android.app.role.ASSISTANT` 候选至少满足以下之一：

- 声明 `BIND_VOICE_INTERACTION` 且 `supportsAssist=true` 的 `VoiceInteractionService`；
- 声明导出的 `ACTION_ASSIST` Activity。

因此**服务型默认助理可以合法地没有 `ACTION_ASSIST` Activity**。这正是 `showAssist()` 与 `startLocalVoiceInteraction()` 优先于 `ACTION_ASSIST` 的根本原因。实验设备上，`com.huawei.vassistant` 作为默认助理时 `am start -a ACTION_ASSIST -p com.huawei.vassistant` 返回 `Activity not started, unable to resolve Intent`，但 tile 仍通过语音会话成功唤起它。

## 最终采用的分层策略

1. `TileService.onClick()` 通过系统允许的方式启动一个透明、独立任务的 `AssistantLaunchActivity`。
2. `AssistantLaunchActivity` 成为顶层可见 Activity 后调用 `showAssist(Bundle)`。OEM 若在 `onResume()` 时仍报告 `nowVisible=false`，按窗口焦点与短间隔重试。成功返回 `true` 后立即 finish；该语音会话由系统管理，不随 trampoline 销毁。
3. `showAssist()` 失败时调用 `startLocalVoiceInteraction()`，并等待 `onLocalVoiceInteractionStarted()`；这条路径的会话绑定 Activity，必须保持透明 Activity 存活直至 `onLocalVoiceInteractionStopped()`。
4. 仍失败时，读取 `Settings.Secure.ASSISTANT` / `VOICE_INTERACTION_SERVICE`，将 `ACTION_ASSIST` 限定到当前默认助理包并启动其专用 assist Activity。绝不启动普通 launcher/home Activity，也不使用未限定包的 `ACTION_ASSIST`。

## 关键源码与文档

- [Activity.showAssist(Bundle)](https://developer.android.com/reference/android/app/Activity#showAssist(android.os.Bundle))
- [Intent.ACTION_ASSIST](https://developer.android.com/reference/android/content/Intent#ACTION_ASSIST)
- [VoiceInteractionService](https://developer.android.com/reference/android/service/voice/VoiceInteractionService)
- [VoiceInteractionSession](https://developer.android.com/reference/android/service/voice/VoiceInteractionSession)
- [Android Roles](https://source.android.com/docs/core/permissions/android-roles)
- [AOSP Activity.java](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/app/Activity.java)
- [AOSP ActivityClientController.java](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/services/core/java/com/android/server/wm/ActivityClientController.java)
- [AOSP AssistUtils.java](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/com/android/internal/app/AssistUtils.java)
- [AOSP VoiceInteractionManagerService.java](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/services/voiceinteraction/java/com/android/server/voiceinteraction/VoiceInteractionManagerService.java)
- [AOSP VoiceInteractionSessionConnection.java](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/services/voiceinteraction/java/com/android/server/voiceinteraction/VoiceInteractionSessionConnection.java)
- [AOSP AssistManager.java](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/packages/SystemUI/src/com/android/systemui/assist/AssistManager.java)
- [AOSP PhoneWindowManager.java](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/services/core/java/com/android/server/policy/PhoneWindowManager.java)
- [PermissionController roles.xml](https://android.googlesource.com/platform/packages/modules/Permission/+/refs/heads/main/PermissionController/res/xml/roles.xml)
