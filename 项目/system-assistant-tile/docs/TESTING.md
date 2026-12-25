# 真机测试记录

测试设备：HUAWEI LIO-AN00，Android 12 / API 31 / EMUI 14.0.0，Wi-Fi ADB `192.168.1.104:5555`。
构建：Gradle 8.7 + AGP 8.5.2 + Kotlin 1.9.24 + Android SDK 34，JDK 21，离线 `assembleDebug` 成功。APK `805 KB`，install `-r -g` 成功，无运行时权限。

## 1. Tile 注册与可见性

```
adb shell cmd statusbar add-tile com.example.systemassistanttile/.SystemAssistantTileService
adb shell settings get secure sysui_qs_tiles
  → custom(com.example.systemassistanttile/.SystemAssistantTileService),...
```

控制中心截图 `test-evidence/qs-before.png` / `current-qs.png` 显示第一行第一个磁贴标签为「系统助手」。

发现并修复：最初 `android:exported="false"` 时 EMUI SystemUI 报 `Permission Denial: Accessing service ... is not exported`，磁贴不响应。改为 `exported="true"`（仍由 signature 级 `BIND_QUICK_SETTINGS_TILE` 保护）后，`TileLifecycleManager` 正常 bind，真实 UI 点击产生：

```
I/SystemAssistantTile: tile click: sent via Intent
I/ActivityTaskManager: START u0 {cmp=com.example.systemassistanttile/.AssistantLaunchActivity ...}
```

> 该设备是 Android 12，所以走 `startActivityAndCollapse(Intent)`；Android 14+ 分支使用 PendingIntent。

## 2. 当前默认助理确实由系统决定

测试期间设备默认助理曾分别为：

| 阶段 | `Settings.Secure.ASSISTANT` / role holder | tile 结果 |
| --- | --- | --- |
| A | `com.facebook.aura/.assist.HatchVoiceInteractionService` | 启动透明 Activity，系统显示 `VoiceInteractionSession` 窗口；另一次进入 Google Assistant `voice.robin.main.MainActivity`（EMUI 在切换/授权期间会改写 role） |
| B | `com.huawei.vassistant/.voiceui.service.FakeVoiceInteractionService` | `dumpsys window` 中 `VoiceInteractionSession` 窗口 owner `package=com.huawei.vassistant`，与当前默认一致 |
| C | `com.google.android.googlequicksearchbox/...GsaVoiceInteractionService` | `dumpsys voiceinteraction` 显示 Google `NgaVoiceInteractionSessionService`，tile 仍触发 `onLocalVoiceInteractionStarted`/`showAssist` |
| D | `com.openai.chatgpt/...AssistantVoiceInteractionService` | 前景变为 `com.openai.chatgpt/com.openai.voice.assistant.AssistantActivity`，会话 `mShown=true` |

代码中没有任何上述包名；结果随系统默认助理切换而切换，满足「必须调用系统当前默认数字助理」。

## 3. 首选 `showAssist()` 验证

最终 APK 的日志：

```
I/AssistantLaunch: showAssist returned true (attempt 2)
```

说明 `Activity.showAssist()` 被系统接受；AOSP 中该返回值来自 `ActivityClientController.showAssistFromActivity()` → `AssistUtils.showSessionForActiveService()` → `VoiceInteractionManagerService`，即当前 active `VoiceInteractionService` 的真实语音会话。第一次 attempt 失败是 EMUI 的可见性时序：

```
W/ActivityTaskManager: showAssistFromActivity failed: caller ... is not visible
```

最终实现通过 `onWindowFocusChanged()` + 最多 6 次 120 ms 重试解决，不依赖固定长 sleep。

## 4. 兼容路径 `startLocalVoiceInteraction()` 验证

生命周期修复后，点击 tile 2 秒仍保持：

```
mCurrentFocus=Window{... u0 VoiceInteractionSession}
mFocusedApp=ActivityRecord{... com.example.systemassistanttile/.AssistantLaunchActivity}
I/AssistantLaunch: onLocalVoiceInteractionStarted: active assistant voice session is shown
```

按 Back 后：

```
I/AssistantLaunch: onLocalVoiceInteractionStopped
mCurrentFocus=Window{... com.huawei.android.launcher/...}
```

修复点：早期版本在语音会话显示后 2.2 秒自动 `finishAndRemoveTask()`，反而触发 `notifyActivityDestroyedLocked()` 关闭会话；最终版本在 `showAssist()` 成功后才立即 finish（系统会话不绑定调用者），仅在 local session 路径保持 Activity 至 `onLocalVoiceInteractionStopped()`。

## 5. 服务型默认助理与 `ACTION_ASSIST` 的边界

在默认助理为 HiVoice 服务型组件时：

```
adb shell am start -a android.intent.action.ASSIST -p com.huawei.vassistant
Error: Activity not started, unable to resolve Intent ...
```

但 tile 通过系统语音会话成功唤起。证实「服务型 `ROLE_ASSISTANT` 可以没有 ACTION_ASSIST Activity」，也说明 `showAssist()` 优于把 `ACTION_ASSIST` 当主路径。兜底 Intent 只会 `setPackage()` 到系统当前默认助理包，不会打开未限定选择器或普通主页。

## 6. 用户确认

用户在实际点击控制中心「系统助手」后回复「成了！」，确认下拉控制中心 → 点击磁贴 → 唤起当前默认助理的最终效果。

## 截图

- `qs-before.png`、`qs-before-3.png`、`current-qs.png`：控制中心中的「系统助手」磁贴。
- `qs-after-tap-3-2s.png`：点击后 `VoiceInteractionSession` 保持焦点时的画面。
- `qs-after-showAssist.png`：默认助理语音层/会话画面。
- `final-confirmed-after-tap.png`：最终 `showAssist()` 测试期间系统弹出的 OEM 辅助应用授权界面（切换默认助手后的系统权限确认，非本应用 UI）。
