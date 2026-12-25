# 工作区备份

`default-workspace` 里值得留档的内容，整理于 2026-12-20，补全上传于 2026-12-25。
原始工作区未删除任何文件，这里是一份可单独拉走的副本。

## 目录

| 目录 | 内容 |
|---|---|
| `文档/` | 抖音复盘与口播稿、古诗文默写、student-pc 离线页及其资源目录 |
| `video-scripts/` | WowType 宣传片分镜、旁白与评审稿 |
| `dsh-model-tpm-limit/` | DSH 按模型 TPM 限流插件（源码与文档，无 node_modules） |
| `model-tpm-limit-tests/` | 上述插件的测试脚本 |
| `项目/box-agents/` | box 云桌面探针与基准脚本 |
| `项目/chrome-agent/` | 常驻 Chrome 控制脚本与配置（不含 profile/Cookie） |
| `项目/firefox-control/` | Firefox Marionette 插件与探针脚本（不含浏览器 profile） |
| `项目/nav-report/` | 国内导航软件对比报告：PPTX、Univer、规格与校验材料 |
| `项目/phone-re/` | B 站客户端逆向抓包页面与脚本（不含 APK/NDK 解包） |
| `项目/phone-unbrick/` | OPPO 救砖脚本与日志（不含 2G 系统镜像、第三方 edl 源码） |
| `项目/plugin-organizer/` | 插件整理器相关视频工程：apple-film、project-intro-video、code/aivideo 的源码、成片与文案（不含渲染帧、TTS venv/模型） |
| `项目/screenwake/` | 安卓亮屏实验脚本、映射与截图（不含原始 logcat） |
| `项目/system-assistant-tile/` | 安卓磁贴 Gradle 项目与测试截图（不含 build/） |
| `项目/telemetry-audit/` | 手机遥测分析报告与扫描脚本（不含 APK 与原始 logcat） |
| `项目/waybar-m3/` | niri/waybar Material 3 配置 |
| `项目/waydroid-net/` | tun2socks 组网脚本与 C 源码（不含预编译二进制） |
| `项目/ytm-tester/` | YouTube Music / Gemini 双通 IP 筛选脚本与实测输出（不含抓包 HTML） |
| `项目/dsh-import-2026-10-04/`、`fliptext/`、`pelican-bicycle/` | 导入脚本、单页 demo |
| `素材/搞笑视频常用音效包/` | 401 个分类好的搞笑音效 WAV 与清单 |
| `工作区结构图.md`、`大文件-待清理/清单.md` | 整理说明与大文件体量清单 |

## 有意没有放进来的

- **凭据与登录态**：Karing 备份（含订阅 token/UUID）、Chrome/Firefox 的浏览器 profile、
  unischool 抓包脚本里的 accessToken 与学号、ytm-tester 旧脚本中的硬编码 UUID。
- **大二进制**：`phone-unbrick/images/system.raw.img`（2.0 G）、第三方 App 的 APK（微信、B 站、校园 App 等）、
  NDK 包与解包、waydroid 镜像、tun2socks 预编译二进制。
- **可重建的中间产物**：`plugin-organizer/project-intro-video/render/frames`（8.3 G）、
  QA 帧目录、TTS venv 与模型权重（每个 260 M 左右）、node_modules、Gradle build、
  原始 logcat 与抓包 HTML（含设备/Wi-Fi 痕迹）。
- **工具状态**：`.agent-teams/`、`.ph-home/`、`.phone-harness/`、`.pylibs/`、`_archive/`。
- **调试截图**：`素材/截图/`（浏览器调试截图与 `.shots/` 旧稿，约 52 M）。
- **已单独维护的 git 仓库**：`plugin-organizer`、`WowType`、`waydroid_script`、`phone-unbrick/edl`
  仍各自有远端，只把其下的视频/笔记类成果收进了本备份。

## 使用

- 音效包：直接用 `试听索引.html` 试听，文件在 9 个分类目录里。
- 视频工程：进入对应目录按 README 运行；渲染前需重新生成帧、TTS 环境或安装依赖。
- 敏感内容请勿再提交到本仓库（当前为 public）。
