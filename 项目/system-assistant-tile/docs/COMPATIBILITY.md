# 厂商兼容性与 TileService 细节

## TileService 启动方式（核实）

- API 24–33：`startActivityAndCollapse(Intent)`。AOSP 12/13 实现直接 `startActivity(intent)` 并通知 SystemUI 折叠面板。
- targetSdk 34+：AOSP `TileService` 用 compat change `START_ACTIVITY_NEEDS_PENDING_INTENT = 241766793L` 禁止 `Intent` 重载，调用会抛 `UnsupportedOperationException`。必须改用：
  `PendingIntent.getActivity(..., FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE)` + `startActivityAndCollapse(PendingIntent)`。
- Android 14 `TileLifecycleManager` 对 targetSdk 34+ 的 tile 绑定不再附加 `BIND_ALLOW_BACKGROUND_ACTIVITY_STARTS`，因此普通 `startActivity()` 没有通用后台启动豁免；由 SystemUI 发送 PendingIntent 是安全路径。
- 本项目同时保留 Android 7–13 的 Intent 重载与 Android 14+ 的 PendingIntent 重载，并对 OEM 提前 backport compat gate 的情况做异常回退。

## Manifest

- 必需：`android.permission.BIND_QUICK_SETTINGS_TILE`、`android.service.quicksettings.action.QS_TILE` intent-filter、`android:exported="true"`。
- `ACTIVE_TILE`、`TOGGLEABLE_TILE`、tile 状态、设置 Activity 均非必需。
- `StatusBarManager.requestAddTileService()` 是 API 33+ 的可选便利入口，不依赖它也能从控制中心编辑面板添加。
- 应用不申请 `QUERY_ALL_PACKAGES`；`resolveActivity()` 只用于收窄当前默认助理包内的 `ACTION_ASSIST` 入口。

## 默认助理解析

`RoleManager.ROLE_ASSISTANT`（API 29+）没有公开的 `getRoleHolders()`；系统把角色持有者镜像到 `Settings.Secure.ASSISTANT` 与 `VOICE_INTERACTION_SERVICE`。本项目的兜底逻辑读取这两个 secure key 得到包名，再用 `setPackage()` 限制 `ACTION_ASSIST`。选中的包名完全来自设备当时设置，代码里没有 Google/Bixby/小艺/ChatGPT 等常量。

`ROLE_ASSISTANT` 允许两种形态：服务型 `VoiceInteractionService` 或 Activity 型 `ACTION_ASSIST` 入口。服务型默认助理可能没有可解析的 `ACTION_ASSIST` Activity；因此首选 `showAssist()`，它让系统自己决定当前 active 服务，而不是由应用猜组件。

## OEM 差异（社区报告 + 实测，不作保证）

- **Pixel / AOSP**：标准角色与 `VoiceInteractionService` 行为最一致，`showAssist()` 最稳定。
- **Huawei EMUI 12 / HarmonyOS(Android APK)**：实测 `showAssist()` 在窗口完全可见后返回 `true`；`startLocalVoiceInteraction()` 也可显示 `VoiceInteractionSession` 窗口。`cmd statusbar click-tile` 在此设备不可靠，真实 UI 点击有效。部分 SystemUI 从独立 uid 绑定 tile，service 必须 exported。
- **Samsung One UI**：可更换默认数字助理应用，但 Bixby 的完整语音入口与硬件键可能受 privileged 权限保护；外部 `ACTION_ASSIST` 有时落到 Bixby Home 而非全语音层。
- **Xiaomi/HyperOS、OPPO/ColorOS、vivo/OriginOS**：保留标准 `ACTION_ASSIST` 解析，但长按电源/角落手势等硬件入口常为系统私有；国内 ColorOS 有硬编码 Breeno 的报告。
- **HarmonyOS NEXT**：不运行 Android APK，本项目不适用。

厂商私有入口/extra 没有稳定的公开文档，本项目不依赖任何 OEM extra。用户切换系统默认助理后，tile 下一次点击自动跟随新的系统选择。

## Intent extras

`EXTRA_ASSIST_INPUT_HINT_KEYBOARD` 只是键盘输入提示；`EXTRA_ASSIST_CONTEXT`、`EXTRA_ASSIST_PACKAGE`、`EXTRA_ASSIST_UID`、`EXTRA_ASSIST_INPUT_DEVICE_ID` 是上下文，不是强制语音开关。`ACTION_VOICE_COMMAND`、`VOICE_SEARCH_HANDS_FREE` 是旧的识别/搜索入口，不等于当前默认助理。本项目的兜底 Intent 仅显式设置键盘提示为 false，不伪造系统上下文。

## 平台政策

Quick Settings 设计指南建议磁贴不要只用作普通 App 快捷方式。本项目是系统助手调用而非 App 主页快捷方式，且不需要申请成为默认助理或敏感权限，因此不触发 default-handler 同意流程。Google Play 未发现明文禁止 `ACTION_ASSIST`；具体上架审核仍以当时政策为准。

## 参考

- [TileService](https://developer.android.com/reference/android/service/quicksettings/TileService)
- [Quick Settings tiles guide](https://developer.android.com/develop/ui/views/quicksettings-tiles)
- [Android 14 behavior changes](https://developer.android.com/about/versions/14/behavior-changes-14)
- [Background activity starts](https://developer.android.com/guide/components/activities/background-starts)
- [Android Roles](https://source.android.com/docs/core/permissions/android-roles)
- [AOSP TileService](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/service/quicksettings/TileService.java)
- [AOSP TileLifecycleManager](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/packages/SystemUI/src/com/android/systemui/qs/external/TileLifecycleManager.java)
- [AOSP CustomTile](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/packages/SystemUI/src/com/android/systemui/qs/external/CustomTile.java)
- [AOSP AssistManager](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/packages/SystemUI/src/com/android/systemui/assist/AssistManager.java)
