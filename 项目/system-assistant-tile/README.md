# 系统助手 · Quick Settings Tile

一个只使用 Android 原生 API、无 AndroidX / 第三方依赖、无权限、无 Root 的轻量 Kotlin 应用。下拉控制中心 → 点击「系统助手」→ 唤起系统当前设置的默认数字助理。

## 交付物

- `system-assistant-tile.apk`：已签名 debug APK（可直接 adb 安装）。
- `app/`：完整 Kotlin + Gradle 源码。
- `docs/RESEARCH.md`：AOSP 调用链与接口取舍。
- `docs/COMPATIBILITY.md`：厂商兼容性与限制。
- `docs/TESTING.md`：真机测试记录。
- `test-evidence/`：控制中心与助手唤起截图。

## 实现要点

| 层 | 做法 |
| --- | --- |
| Tile | `TileService`，`BIND_QUICK_SETTINGS_TILE` + `QS_TILE` intent-filter；Android 14+ 使用 `startActivityAndCollapse(PendingIntent)`，Android 7–13 使用 `startActivityAndCollapse(Intent)` |
| 透明 Activity | 独立、无动画、透明任务，成为当前顶层可见 Activity 后调用系统 API |
| 首选 | `Activity.showAssist(Bundle)`：直接要求系统显示当前 active `VoiceInteractionService` 的语音会话，带 assist/截图上下文 |
| 次选 | `Activity.startLocalVoiceInteraction(Bundle)`：同上但 `SHOW_SOURCE_ACTIVITY`，生命周期绑定到调用 Activity |
| 兜底 | 从 `Settings.Secure.ASSISTANT` / `VOICE_INTERACTION_SERVICE` 得到当前默认助理包，将 `ACTION_ASSIST` 严格限定到该包 |
| 禁止项 | 不硬编码任何助手包名；不打开普通 App 主页；不使用隐藏 API、签名权限、Root、反射或无障碍服务 |

应用 manifest **不申请任何权限**。Tile service 使用 `android:exported="true"` 是因为部分 OEM 的 SystemUI 从独立 uid 绑定它；真正的访问控制是 signature-level `BIND_QUICK_SETTINGS_TILE`。实验设备（EMUI）若不导出会报 `Permission Denial: ... not exported`。

## 添加磁贴

- Android 13+：打开应用一次，点「添加到快捷开关」，接受系统 `StatusBarManager.requestAddTileService()` 对话框；或控制中心编辑面板手动添加。
- Android 7–12：控制中心 → 编辑/加号 → 找到「系统助手」并拖入。
- 测试设备也可用 `adb shell cmd statusbar add-tile com.example.systemassistanttile/.SystemAssistantTileService`。

## 构建

要求 JDK 21、Android SDK Platform 34、Build Tools 34、Gradle 8.7、AGP 8.5.2、Kotlin 1.9.24。项目不含库依赖，可离线使用已缓存插件构建：

```bash
./gradlew --offline :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

本机 SDK 路径写入了 `local.properties`；换机器时改为自己的 `sdk.dir`。若需公开可复现构建，把 `gradle/wrapper/gradle-wrapper.properties` 的 `distributionUrl` 改回官方 `https\://services.gradle.org/distributions/gradle-8.7-bin.zip`。

## 兼容范围

- minSdk 24 / targetSdk 34 / compileSdk 34。
- Pixel/AOSP：首选 `showAssist()` 与系统默认助理角色一致。
- Samsung、Xiaomi、OPPO、vivo、Huawei/HarmonyOS(Android APK 版本)：系统仍可能把私有硬件手势限定给系统组件，但本项目只调用公开平台 API，随系统当前默认助理变化而变化；详见 `docs/COMPATIBILITY.md`。
- HarmonyOS NEXT 不运行 APK，`TileService` 不适用。

## 已知边界

公开 API 能打开当前默认助理的真实 `VoiceInteractionSession`，但无法伪造系统手势的 `SHOW_SOURCE_ASSIST_GESTURE`、SystemUI invocation effect 或 `invocation_type`。这是 Android 的有意限制；本项目选择最接近且完全公开的 `showAssist()` 路径。
