# aivideo · AI 素材归档

本目录是这支宣传片用到的**全部 AI 生成素材与工具链**的归拢副本，
原始素材仍在 `../../project-intro-video/` 与 `../../apple-film/`，两处并存、互不影响。

## 目录

| 路径 | 内容 | 来源 |
|---|---|---|
| `tts/models/` | `zh_CN-huayan-medium.onnx`（63 MB）+ 配置，Piper 中文 VITS | 上次解说片 |
| `tts/venv/` | Piper 1.8.0 离线运行环境（含 espeak-ng 数据），CPU 可跑 | 上次解说片 |
| `tts/build-narration.py` `tts/make-bed.py` | 旁白合成 / 20 s 无缝环境垫音生成 | 上次解说片 |
| `tts/probe/` | 离线合规验证脚本 | 上次解说片 |
| `audio/narration/` | 10 段中文旁白 WAV（22.05 kHz 单声道，−3 dBFS） | 上次解说片 |
| `audio/background/bed.wav` | 20 s 无缝 ambient pad（A minor，numpy 合成） | 上次解说片 |
| `audio/meta.json` | 旁白时长/峰值/字数清单 | 上次解说片 |
| `audio/mix.wav` | 26 秒 Apple 风短片配乐（48 kHz 立体声） | apple-film |
| `audio/make-score.py` | 配乐 + 音效 numpy 合成脚本（可复现） | apple-film |
| `assets/fonts/` | Inter Variable / Display 静态 woff2（OFL） | apple-film |
| `render/capture.mjs` | 逐帧截图渲染器（seek → 双 rAF → Playwright 截图） | apple-film |
| `render/encode.sh` `audit-layout.mjs` `verify-glass.py` `make-cover.py` | 编码 / 版面审计 / 毛玻璃定量断言 / 封面 | apple-film |
| `script/` `subtitles/` `subs/` | 分镜稿、旁白稿、SRT 字幕 | 两处 |
| `cover/` `output/` | 快节奏版封面与成片输出 | 本次 |

## 关键事实

- **TTS 完全离线**：模型 phoneme_type=espeak，espeak-ng 数据随 venv 附带；
  上次已在 `unshare -Urn` 独立网络命名空间内验证过，断网也能合成。
- **无第三方版权素材**：字体仅 Inter（OFL）+ 系统 Noto Sans CJK SC；
  配乐、音效、背景垫音全部 numpy 合成。
- 临时文件统一放工作区 `.tmp/`，**不要写 `/tmp`**。

## 复现

```sh
cd code/aivideo
# 快节奏版（本次新建，见下方 FAST/ 目录说明）
sh run-fast.sh            # 配乐 → 渲染 → 编码
```

---

# 快节奏版（本次新建）

**12 秒 / 8 个硬切 / 30 拍 / 88 枚音效**。26 秒版太慢，这版全部重做。

## 与 26 秒版的差别

| | 26 秒 Apple 风 | 12 秒快节奏 |
|---|---|---|
| 镜头 | 7 个，长推近、交叉淡化 | **8 个硬切**，每个 1.2–1.6 s，无淡入 |
| 节奏 | 6.5 s 呼吸 pad | **BPM 150 / 0.4 s 一拍**，stutter pad 每拍重新触发 |
| 音效 | 约 15 枚 | **88 枚**：8 kick + 8 riser + 8 whoosh + 30 tick + 30 hat + 13 行落位 click + 9 计数 tick + 6 玻璃闪光 + 4 收尾 |
| 卡点 | 光晕呼吸 | 每拍一次**闪白 punch**，硬切瞬间强闪 |
| 字幕 | 3 句长文案 | **7 句短句**，每镜头一句，不重复画面大字 |
| 响度 | −10.5 LUFS | **−11.3 LUFS**，LRA 2.1（动态更紧） |

## 时间轴 / 音效对位

| # | 时间 | 画面 | 音效 |
|---|---|---|---|
| C1 | 0.0–1.6 | logo 三横条 + 产品名 | impact + kick + 4 tick |
| C2 | 1.6–3.2 | 13 行交织 + 大字「乱」+ 拍点抖动 | kick + riser + 13 click |
| C3 | 3.2–4.8 | 横向光线 + 大字「该分组了。」 | kick + whoosh |
| C4 | 4.8–6.4 | 分割线 + 「插件提供 · 8」计数 + 大数字 8 | kick + 9 计数 tick |
| C5 | 6.4–8.0 | 玻璃质感特写（**这是视频画面的视觉特效，不是插件功能**），高光扫两次 | kick + 6 glass + whoosh |
| C6 | 8.0–9.6 | 零侵入 / 自动计数 / 跟随语言 逐条砸入 | kick（加强闪白） |
| C7 | 9.6–10.8 | 「插件设置收纳」+ 英文副标 | kick |
| C8 | 10.8–12.0 | logo + GitHub 落款 | impact + 4 tick + 淡出 |

## 复现

```sh
sh run-fast.sh            # 配乐 → 两版渲染 → 编码 → 验证
sh run-fast.sh verify     # 只跑版面审计 + ffprobe
```

## 实测（2026-11-06）

| 检查 | 结果 |
|---|---|
| 成片 | 16:9 `9.98 MB` / 9:16 `10.45 MB`，均 12.000 s / 30 fps / h264+aac |
| 版面审计 | 16:9 / 9:16 各 8 个镜头中帧，**totalIssues 0** |
| 音效密度 | 检测到 **40 个独立瞬态，3.3 次/秒**；起拍能量为拍内均值 2.4 倍 |
| 硬切验证 | 8 个切点帧间亮度差 **118–151**（0.4 s 拍点 punch 仅 ~36，不构成切镜） |
| 响度 | **−11.3 LUFS** / true peak −1.0 dBFS / LRA 2.1 |

### 修过的两个真实缺陷

1. C3 曾同时出现「乱」和「该分组了。」—— 两个 `.huge` 共用 `$('.huge')` 选择器。改为独立 id。
2. 13 行溢出面板 —— `#fastRows` 的 CSS `top:88px` 与 JS 的 `y=64+i*36` **叠加了两次起点**。行容器 top 归 0，全部由 JS 定位。

## 产物

- `output/apple-film-fast-16x9.mp4` / `output/apple-film-fast-9x16.mp4`
- `output/cover/fast-*.png`（4 张封面候选帧）
- `subs/film-fast.srt`
- `audio/fast-mix.wav` / `audio/make-fast-score.py`

### 关于「毛玻璃」的准确表述（重要）

**毛玻璃只是这支宣传片画面的视觉特效**，用 CSS `backdrop-filter` 实时合成，
用来展示设置面板的质感。它**不是插件的功能**。

插件 `plugin-organizer` 实际做的事只有：
在 DSH 设置导航里画一条带计数的分割线，把插件提供的设置项整组下移，
官方项保持原位；不改宿主 DOM、不重写设置面板，只追加一份样式表。

因此字幕第 5 句从「真毛玻璃 · 只加一层样式」改为
**「不改宿主 DOM · 只加一层样式」**，避免把画面特效误读成产品特性。
`render/verify-glass.py` 里的毛玻璃定量断言也只用于验证**视频渲染**是否真的
启用了 `backdrop-filter`，与产品功能无关。

### 2026-11-06 二次修复（用户反馈）

1. **竖屏大字水平居中失效**：JS 每帧用 `translateY(-50%)` 覆盖了 CSS 为竖屏写的
   `translateX(-50%)`，导致 C2「乱」、C4 大数字「8」偏右。改为按画幅选 transform。
2. **竖屏大字压到字幕**：原 `bottom:14%` 让大字落在 y≈1614，与底部字幕带相撞。
   改到 `top:16%`（面板上方）。
3. **C3 大字顶出画面**：竖屏 230px 字体盒高 723px，`translate(-50%,-50%)` 后
   y=-85.8 溢出。收到 150px + `top:44%`。
4. **「真毛玻璃」误导**：毛玻璃只是**视频画面**的 CSS 特效，不是插件功能。
   字幕第 5 句改为「不改宿主 DOM · 只加一层样式」，第 3 句改为
   「官方 5 项 · 插件 8 项」（避免与第 5 句重复），SRT 同步。
5. `audit-fast.mjs` 新增两条断言：竖屏大字水平居中、大字不与字幕带重叠，
   并只检查当前激活 `.cut`（隐藏元素的 rect 全为 0 会误报）。

修复后 `sh run-fast.sh verify`：16:9 / 9:16 **totalIssues 均为 0**，
两版成片重新渲染并编码（12.000 s / h264+aac）。
