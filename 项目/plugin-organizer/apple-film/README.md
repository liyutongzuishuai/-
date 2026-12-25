# apple-film · 插件设置收纳

Apple 发布会语感的 26 秒宣传短片，**双画幅**（1920×1080 / 1080×1920），
核心视觉母题是一块真 `backdrop-filter` 毛玻璃 —— 不是贴图，是浏览器实时合成。

## 一键跑

```sh
sh run.sh            # 配乐 → 两版逐帧渲染 → 编码 → 封面
sh run.sh audio      # 只合成配乐
sh run.sh render     # 只渲帧（可 --resume 续渲）
sh run.sh encode     # 只编码 + 出封面
```

产物：

| 文件 | 说明 |
|---|---|
| `output/apple-film-16x9.mp4` | 1920×1080 · 30 fps · h264 high 16 Mbps · aac 192k |
| `output/apple-film-9x16.mp4` | 1080×1920 · 同上（重新排版，非裁切） |
| `output/cover/*.png` | 封面候选帧 |
| `subs/film.srt` | 平台字幕 |

## 结构

```
index.html     7 个镜头 + 贯穿 S2–S4 的同一块玻璃面板
style.css      设计令牌（16:9 / 9:16 两套）+ 毛玻璃配方 + 逐字揭示
main.js        时间轴、缓动、13 行设置列表、镜头状态机
assets/fonts/  Inter（可变 + Display 静态），中文字走 Noto Sans CJK SC
render/        capture.mjs（逐帧截图）、encode.sh、verify-glass.py
audio/         make-score.py（numpy 合成配乐，48 kHz 立体声）
```

## 为什么用逐帧截图而不是录屏

`main.js` 把每个视觉量都写成 `window.__seek(t)` 的纯函数，
渲染器对 780 个时刻各截一帧，同一时刻永远得到同一张图；
录屏会掉帧、受 GPU 调度影响，且无法保证两版画幅一致。

渲染器沿用 `../project-intro-video/render/capture.mjs` 已验证的骨架
（静态服务 → seek → 双 rAF → CDP 截图 → PNG 尺寸校验 → 断点续渲），
新增 `--vw/--vh/--dpr/fps/duration/out/page/stills` 参数与 2× 超采样。

## 毛玻璃如何成立

```css
background: rgba(255,255,255,.062);
backdrop-filter: blur(40px) saturate(200%) brightness(1.08);
border: 1px solid rgba(255,255,255,.20);
box-shadow: 0 44px 96px rgba(0,0,0,.58), inset 0 1px 0 rgba(255,255,255,.52);
```

背后必须有东西可模糊，所以 `#blobs` 铺了三团径向光晕并在时间上缓慢漂移；
S5 特写把光斑收紧、`saturate` 提到 285%，再叠一道 102° 高光斜带 ——
玻璃才是"透"的，而不是一块哑光塑料。

`render/verify-glass.py` 把这件事变成可复现的证据：同一帧渲两遍
（正常 / 强制 `backdrop-filter:none`），卡片区域的局部梯度能量必须低 15% 以上。

## 时间轴

| # | 时间 | 画面 |
|---|---|---|
| S1 | 0.0–3.4 s | 三条横条从中心长出，叠成 logo，一道基线亮起 |
| S2 | 3.4–7.6 s | 毛玻璃面板落位，13 行设置逐条滑入，末尾三行挤到重叠 |
| S3 | 7.6–11.0 s | 面板下沉失焦压暗；一条 1px 线自中心画出；大字「该分组了。」逐字揭示 |
| S4 | 11.0–15.6 s | 复位对焦；官方 5 行不动、插件 8 行下沉 26px；分割线 + 胶囊「插件提供 · 8」计数滚动 |
| S5 | 15.6–19.4 s | 玻璃特写：三色光斑在背后漂移，卡片立体斜入回正，高光斜扫 |
| S6 | 19.4–23.0 s | 黑场中「插件设置收纳」逐字浮现，`PLUGIN-ORGANIZER` 字距收紧到位 |
| S7 | 23.0–26.0 s | 三个关键词 + GitHub 落款，淡出黑场 |

## 已知依赖

- Chrome：`/usr/bin/google-chrome`（headless 截图）
- `playwright-core`：默认从 `~/.dsh/profiles/web/node_modules` 解析，可用 `PW_CORE=` 覆盖
- ffmpeg：需带 `libopenh264` / `aac`
- python3 + numpy + Pillow（合成配乐与验证）

## 实测结果（2026-11-06）

| 项目 | 数值 |
|---|---|
| 逐帧渲染 | 780 帧 / 版，3 worker，1× 渲染约 14 分钟/版（2× 超采样在软件合成下每帧 18 s，已回退） |
| 成片 | 16:9 `6.7 MB / 2.11 Mbps`，9:16 `7.2 MB / 2.32 Mbps`，均 26.000 s / 30 fps / yuv420p |
| 编码质量 | 与原始帧对比 **PSNR 平均 43.1 dB**（最低 34.8 dB） |
| 音频 | 48 kHz 立体声，**−10.5 LUFS / true peak −1.5 dBFS**（首版 −13.7 LUFS 偏小，已做中频提升 + 压缩） |
| 毛玻璃验证 | `verify-glass.py` 在 t=18.1 s：梯度能量 0.234（开） vs 0.572（关），**ratio 0.409 < 0.85 → PASS** |
| 布局审计 | `audit-layout.mjs`：9:16 全过；16:9 仅 S2 最后一行溢出面板 —— 那是"装不下"的设计意图 |

### 已知取舍

- 系统只有 `libopenh264`（无 libx264），且它把码率钳在 ~2 Mbps；VAAPI / QSV / AMF / Vulkan 硬件编码在此机器上均初始化失败。
  43 dB 的 PSNR 对这个低运动、大片纯色的内容够用；若换到有 libx264 的机器，把 `encode.sh` 的 `-c:v` 换成 `libx264 -crf 16` 可再上一档。
- 8-bit 输出在暗紫→暗青的极缓渐变处仍有轻微色带，1080p 全屏几乎不可见。

## B 站投稿（2026-11-06 追加）

依据 [B 站封面指南](https://peituka.com/blog/bilibili-video-cover-guide) 与
[平台尺寸速查](https://toolun.com/zh/tool/cheat-social-sizes)：

- 封面 **1146×717**，上传后按 16:9 裁切（上下各丢约 36px），**右下角会被时长标签遮挡**。
- 文件大小 5 MB 以内；标题上限 80 字符，建议 20–30 字。

### 封面生成

```sh
# 1. 渲染 2× 底图（临时文件统一放工作区 .tmp/，不要写 /tmp）
node render/capture.mjs --page cover.html --stills 0 \
  --vw 1146 --vh 717 --dpr 2 --out ../.tmp/cover
# 2. 下采样 + 16:9 裁切预览
python3 render/make-cover.py
```

源：`cover.html` / `cover.css`；面板实拍取自 `output/cover/cover-16x9-s4.png`。

投稿文案见 `output/publish.md`（标题 / 简介 / 标签 / 事实核对表）。

### 实测约束

| 项 | 结果 |
|---|---|
| 尺寸 | 1146×717 PASS |
| 大小 | 0.39 MB PASS（<5 MB） |
| 16:9 裁切可见区 | 1146×645 PASS，大字/副标/标签全保留 |
| 右下角安全区 | 亮像素(>120) 占比 0.0% PASS，无文字/关键信息 |

## 一键验证（`sh run.sh verify`）

退出码 0，实测输出：

| 检查 | 结果 |
|---|---|
| 毛玻璃定量断言（t=18.1 s） | 梯度 0.234 / 0.572 = **0.409 < 0.85 → PASS** |
| 版面审计 16:9 | **totalIssues 0** |
| 版面审计 9:16 | **totalIssues 0** |
| 成片 16:9 | h264 1920×1080 + aac，26.000 s |
| 成片 9:16 | h264 1080×1920 + aac，26.000 s |

16:9 的 S2 刻意让最后一行溢出面板，表现"装得太多"；`audit-layout.mjs`
把这两帧的 `row-out-of-panel` 列为已知例外，其余任何越界/重叠都会让验证失败。
