# 作品 01 · 余晖（Afterglow） — 把 220 ms 的收窄拍成一道光在玻璃上划过

- **时长 34.00 s**（1020 帧 @30 fps）· 1920×1080 · 30 fps · **5 个场景** · 无音轨
- **logline**：光标是瞬时的，光不是。
- **色板 tokens**（全部取自 `config.def.h` 的 dark starlight 表）

| token | hex | 用途 |
| --- | --- | --- |
| `--bg` | `#242424` | 默认背景（`defaultbg`），全片唯一底色 |
| `--white` | `#ffffff` | 光标方块（`cursor` 槽位）、主文 |
| `--fg` | `#e6e6e6` | 次一级正文 |
| `--gray` | `#616161` | 说明句、刻线、读表 |
| **`--accent`** | **`#24acd4`** | **蓝 = 光本身，以及光的读数（220 ms / 18 cells / 0.70）。全片 accent 只服务"光"这一件事** |
| `--core` | `#5dc5f8` | 白热核：只在撞击的 1–3 帧出现，不允许停留 |
| `--teal` | `#13c299` | **声明不使用**（本片只需一个 accent，多一个就把贵气稀释成配色板） |

- **字体与字号阶梯**（3 级 + 1 个等宽）
  - `R1 显示级` 96–200 px · **JetBrains Mono 500** — 只给 `fat`（200）与两个数字（96）
  - `R2 正文级` 38–46 px · **Inter 300**（数字内联时切 JetBrains Mono 500 / 46）
  - `R3 微标签` 24–26 px · **JetBrains Mono 400**，不透明度 .28–.60
  - 等宽字体在两个层级里以不同字号复现，属于同一族；全片只用这 2 个字体家族。

---

## 0 设计方向

**look：一块 60% 不透明的黑玻璃，放在一间几乎全黑的房间里。**
画面由三层叠成：`房间`（极暗、被 46 px 预模糊的一块窗形暖光 + 一条冷灰渐变）→ `玻璃`（`rgba(36,36,36,0.60)` + 40 px 模糊，产品默认 60% 背景不透明度就长这样）→ `光`（光标方块与楔形拖尾，唯一的高亮度物）。没有标题栏、没有边框、没有圆角面板、没有阴影卡片——它就是一个 frameless 窗口（`decorations = 0`），画面里唯一的"UI"是一个白色方块和它留下的三角形。

**字系统：所有数字用等宽，所有句子用 Inter 300。**
等宽的读数感（`220 ms`、`18 cells`、`0.70`）是这支片子的"仪表"，它们的角色是**给感觉标定刻度**，不是炫技；句子一律 38 px、`--gray`，只让一个词跳到 `--white` 或 `--accent`。字距：Inter 300 用 0.01em；等宽标题用 0.02em（宽一点更贵）。所有文字安全区 x∈[144, 1776]、y∈[96, 1000]，任何字不贴边、不被裁。

**运动语言：只有一条曲线家族——收窄。**
- 进场一律 `expo.out`（1.6 倍慢于出场），出场一律 `power2.in` 且短 60–70%。
- 拖尾有它**自己的物理**，不许用大气泡 easing 覆盖：长度按 (1−p)² 衰减（`trail.c` 里 `ease = (1 - phase); ease *= ease`），也就是 **长度 `power2.in`、不透明度 `linear`**，两者都是 220 ms。这条写死在脚本里，任何场景都不许换成 `expo.out`——换成 `expo.out` 会变成"光在滴落"，那是另一个产品的质感。
- 全片只有**一次**运动是"快"且"大"的（24.20 的撞击，18 格）；其余瞬移都是 0 时长的一格或三格，幅度小到像心跳，剩下的全是 0.4–6.4 s 的慢动作与静止。慢不是没节奏，慢是把 220 ms 撑开给你看。
- 镜头只做两件事：**极慢推近**（每场景 0.4–3.5%，`sine.inOut`）与**一次拉远**（S2→S3，为了把 18 格的量尺装进画）。转场全部横向推 / 拉远 / 虚焦 / morph，**没有一处整屏淡出**。

**声音策略（无音轨）：把 220 ms 当节拍器。**
- 0.00–3.20 完全无句可读，只有一块光和它最后 0.40 s 的余烬——观众的"听觉"被迫变成眼睛。
- 全片三处"打击"由同一个数字供能：220 ms 的线出现三次（S1 一次小、S2 拉长十倍、S4 全速）。耳朵没有声音，就用**同一根线的长度**当重音。
- 节拍用"绝对静止"当休止符：23.95–24.20（7 帧整屏不动，唯一动的是房间的一块光斑）、25.00–26.10（1.1 s 空场）。这是静音片里唯一的"响"。
- 屏上英文自己承担全部信息，不需要旁白与字幕。

### 7 秒记忆点（24.20–31.20 · 单独成段）

**"一次点击，一道 18 格的光，220 ms 后被吃掉，屏幕上什么都没打出来。"**

23.95–24.20 是 7 帧绝对静止：整块玻璃全黑，只有 19 个暗蓝刻度点（18 格）横躺在画面上（S3 留下的量尺），光标方块停在量尺的**最左端**。24.20 那一帧，光标**没有过程**地出现在 18 格之外（最右端）——0 ms，因为光标本来就是瞬时的；于是从旧位置到新位置之间，凭空长出一条 1555.2 px 长、峰值不透明度只有 0.60 的三角形光，尖端在最左（旧位置），底边包住最右的白色方块。这一帧亮过全片任何一帧，房间被它照亮 10%（60% 的玻璃把光漏到桌上——这是产品"背景半透明"唯一一次被当成叙事工具）。然后 220 ms 内，长度按 (1−p)² 从 1 收到 0、透明度线性归零：光不是淡出，是**先被猛吃掉大半，再慢慢在地板上死掉**（p=0.5 时只剩 25% 长度）。留下两样东西：旧位置上 0.5 不透明度的方块轮廓，0.45 s 后消失；以及量尺上的 19 个点，被这一次全部用完，闪一下（.30→.55→.12）。1.1 s 空场之后才出现唯一一句话：`that was 220 ms.`

换个产品就不成立：只有"光标立即到位、余晖 220 ms 收窄淡出、最多 18 格"的终端，才会在你眼前把一次按键变成一道会消失的光。

---

## 1 分镜表

> 单位网格：`--cell: 24px × 44px`（1× 时）。"18 格"在 1× 是 432 px，把它做成可量的像素是本片全部构图的基础。每个场景一个镜头倍率，记作 `Z`。

| # | 起止(s) | 画面（谁在屏上、什么层级） | 屏上文字（逐字） | 运动（元素 → 属性 → 时长 → easing） | 出场转场 |
| --- | --- | --- | --- | --- | --- |
| **1 REST** | 0.00–6.40<br>`Z=3.6` | 微距：`$ make check` 一行极暗等宽字（86.4 px/字，`--gray` @.45）横在 y≈700，末尾一个 86.4×158.4 白色方块光标 = 全片唯一高亮。它右侧 1 格里还躺着一条正在死掉的楔形（第 0 帧就在死）。房间在玻璃后面。 | `$ make check`（.45 暗）<br>`at rest · no frames`（26 px）<br>`no titlebar · bg 60% · 20 pt mono`（24 px @.28）<br>`the cursor is instant.`<br>`the light is not.` | 楔形（开局残余 p=0.82）→ 长度/透明度 → 0.40 s → `linear`<br>光标方块 → `filter:brightness` 1.30→1.00 → 0.95 s → `expo.out`<br>`$ make check` → `filter:blur` 0→3 px → 6.4 s → `sine.inOut`（越推越虚，只虚背景）<br>镜头 `.cam` → `scale` 1.000→1.035 → 6.4 s → `sine.inOut`<br>`at rest · no frames` → `opacity` 0→.45 / `y` 8→0 → 0.50 s → `expo.out`<br>同上 → `opacity` .45→0 / `y` 0→−6 → 0.40 s → `power2.in`（3.20 后 90 ms 内退净）<br>**光标跳跃** → `translateX` 0→86.4 px → **0 s** → 无（瞬时）<br>新楔形 → 长度 1→0 / 透明度 .34·.60→0 → **0.220 s** → `power2.in` / `linear`<br>`the cursor is instant.` → `opacity` 0→1 / `y` 14→0 → 0.55 s → `expo.out`<br>`the light is not.` → 同上，延后 1.25 s | `push-left 0.50 expo.inOut`（新场景自右推入，画面整体向左流，接住镜头的左下push） |
| **2 TAPER** | 6.40–14.80<br>`Z=5.2` | 更近的微距：白色方块贴在右边（x=1600），向左拖出一条 499.2 px（4 格）、高 196.8 px 的楔形，白热核细成 2 px。左侧留白：一组读数。 | `220 ms`（96 px）<br>`0.70`（26 px）<br>`slowed 10×`（26 px）<br>`it narrows, then it's gone.` | 光标 → `translateX` 0→−499.2 px → 0 s<br>楔形 → 长度 1→0.001 → **2.2 s**（220 ms ×10）→ `power2.in`<br>楔形两带 → `opacity` .34/.60→0 → 2.2 s → `linear`<br>核 → `filter:blur` 0→1.6 px → 2.2 s → `linear`（光在玻璃上化开）<br>楔形轮廓 `.silhouette` → `stroke-dashoffset` 1→0 → 0.65 s → `power2.out`<br>轴线 `.axis` → `opacity` 0→.25 → 0.40 s → `power2.out`<br>`220 ms` → 逐字 `opacity` 0→1 / `y` 12→0，stagger .03 → 0.30 s → `expo.out`<br>`220 ms` 下的横线 → `scaleX` 0→1（origin left）→ 0.55 s → `power3.out`<br>`0.70` / `slowed 10×` → `opacity` 0→.60 → 0.40 s → `power2.out`<br>句 → 逐词 0→1，stagger .045 → 0.40 s → `expo.out`<br>轮廓 → `opacity` .25→.10 → 0.80 s → `power2.in` | `zoom 0.60 expo.inOut`（镜头拉远，把 18 格量尺装进画） |
| **3 REACH** | 14.80–22.40<br>`Z=2.4` | 拉远后的全幅：一条 1036.8 px（18 格）的暗刻线躺在 y=700，上面 19 个刻度（每格 57.6 px），最左端停着白色方块（x=144.8）。右边 738 px 是空玻璃 = "再往右没有记忆"。层级：刻度=光，方块=光，文字=仪表。 | `18 cells`（96 px，`data-count` 0→18）<br>`as far as it follows`<br>`past this, nothing.`（24 px） | 刻线 → `scaleX` 0→1（origin left）→ 0.60 s → `power3.out`<br>`18 cells` → `textContent` 0→18 → 1.20 s → `power2.out`<br>19 个刻度 → `opacity` 0→1（0.10 s `expo.out`）→ 0.22 s 内落到 .18（`linear`），stagger .05 → 全波 0.90 s<br>波峰 `.crest` → `translateX` 0→1036.8 px → 0.90 s → `none`（线性光带）<br>句 → 逐词 `opacity` 0→1，stagger .045 → 0.45 s → `expo.out`<br>`past this, nothing.` → `opacity` 0→.70 → 0.45 s → `power2.out`<br>停笔 `.stop` → `scaleY` 0→1 → 0.35 s → `power2.out`<br>镜头 → `scale` 2.40→2.52 → 7.6 s → `sine.inOut`<br>文字 → `opacity`→0 / `y` 0→−10 → 0.35 s → `power2.in` | `blur 0.50 power2.in`（唯一一次虚焦：光要来了，先让画面失去锐度） |
| **4 STRIKE** | 22.40–30.60<br>`Z=3.6` | 撞击：光从 x=144.8 长到 x=1700（1555.2 px = 18 格），尖端在左、底边包住右端白方块；旧位置留一个空心轮廓；房间被照亮一瞬。之后是空场。 | `that was 220 ms.`（26.10 才出现） | 量尺（S3 的 morph 件）→ `scale` 1→1.5（origin left）→ 0.72 s → `expo.inOut`<br>整帧 → `filter:brightness` 1→.82 → 0.50 s → `sine.inOut`（憋气）<br>刻度 19 点 → `opacity` .18→.30 → 0.40 s → `sine.out`<br>**光标 → `translateX` 0→1555.2 px → 0 s**<br>楔形 → 长度 1→0 / 透明度 .34·.60→0 → **0.220 s** → `power2.in` / `linear`<br>`.bloom`（全跨辉光）→ `opacity` 0→.55→0 → 0.06 s / 0.35 s → `expo.out` / `power2.out`<br>`.core-flash` → `opacity` .9→0 → 0.10 s → `expo.out`<br>`.impact`（头部 320 px 光环）→ `scale` .6→1.25→1 / `opacity` .8→0 → 0.20 s → `expo.out`<br>`.origin-ghost` → `opacity` 0→.50（0.06 s `expo.out`）→ 0（0.45 s `power2.out`）<br>色散 `.fringe` → `drop-shadow` 2px→0 / `opacity` .20→0 → 0.22 s → `linear`<br>房间 → `filter:brightness` 1→1.10→1 → 0.06 s / 0.35 s → `expo.out` / `power2.out`<br>镜头 → `data-camera=shake` 3 px / 0.18 s，衰减<br>镜头 → `scale` 3.60→3.66 → 8.2 s → `sine.inOut`<br>刻度 19 点 → `.30→.55→.12` → 0.55 s → `sine.inOut`<br>句 → 逐词 `opacity` 0→1，stagger .05 → 0.45 s → `expo.out`<br>句 → `opacity`→0 / `y` 0→−8 → 0.35 s → `power2.in` | `morph 0.72 expo.inOut`（`data-morph="cell"`：白方块从 x=1700 一路向左飞到 x=620，全片唯一一次逆读向的运动） |
| **5 NAME** | 30.60–34.00<br>`Z=1.0` | 结束卡：`fat` 200 px 等宽字标，右侧紧贴一个 120×168 的白色方块光标（=终端里的提示符位置），下方一句定位、一行地址。左缘 620，右侧留 820 px 空气。 | `fat`（200 px）<br>`a small X11 terminal`<br>`github.com/liyutongzuishuai/fat`（26 px @.55） | 光标方块 → `translate/scale` morph 落位（120×168）→ 自带 0.72 s → 落定后 `scale` 1.06→1 → 0.12 s → `back.out(1.4)`<br>`f` → `opacity` 0→1 / `y` 30→0 / `scale` 1.08→1 → 0.30 s → `expo.out`<br>光标 → `translateX` +120 px → 0 s；随后 3 次 220 ms 拖尾（0.16 s 间隔，fades 交叠成一条连续薄光带）<br>`a` / `t` → 同上，错开 .16 s<br>句 → `opacity` 0→1 / `y` 16→0 → 0.50 s → `expo.out`<br>地址 → `opacity` 0→.55 / `y` 10→0 → 0.40 s → `power2.out`<br>镜头 → `scale` 1.000→1.012 → 3.4 s → `sine.inOut` | 停（最后 0.60 s 真静止，全片不准再调度任何帧） |

---

## 2 逐场景实现说明

### 2.0 公共件 ①：一次拖尾（全片只写一份，场景各自调用）

不要用 CSS 动画做拖尾——它必须能被精确停住、能被 10 倍慢放、能被 morph 带走。用一个 SVG 覆盖层（`viewBox` 以 cell 为单位），两条三角形 band 逐帧重算，公式与 `trail.c` 同构：

```js
// D = 0.220 s；p = 已过时间 / D
const D = 0.220;
const phase = p => Math.min(1, Math.max(0, (p - t0) / D));
const len   = p => Math.pow(1 - phase(p), 2);      // 残余距离 ∝ (1−p)²  → 长度用 power2.in
const op    = p => 1 - Math.min(1, phase(p));      // 透明度线性            → linear
// 峰值：0.70（配置上限）× band 权重：外层 0.48 → 0.34，内层 0.85 → 0.60
const PEAK = { halo: 0.70 * 0.48, core: 0.70 * 0.85 };   // ≈ 0.34 / 0.60
```

- 几何（同 `trailpolygons`）：tip 在 head 后方 `len()` 处；band0 底边半高 = 0.43·cellH（全高 0.86 格），band1 = 0.62 × 那个值、尾端取 0.64 × 长度。**这就是"收窄"**：靠底边被 0.43 裁出楔形、靠两条带的内外差做光晕，不靠 blur 假装。
- 水平移动出横向楔形、垂直移动出纵向楔形（按滞后方向哪一轴占优决定），S1–S5 全部是横向。
- 静止时 `active=false`，**一帧都不调度**（产品事实：静止不产生动画帧）。S1 的 0.40–3.20 就是这句事实的画面。
- 时间驱动用毫秒计时（`performance.now()`），不要用 30 fps 帧计数：220 ms ≈ 6.6 帧，取整成 7 帧就是 233 ms，会破坏"三处同一根线"的节拍锚。

### 2.0 公共件 ②：玻璃三层

```
.glass-room     房间：2 个绝对定位块（一块暖灰窗形 rgba(210,190,170,.10)、一条冷灰斜渐变 rgba(150,170,190,.06)），filter: blur(46px)
.glass-pane     rgba(36,36,36,0.60) + backdrop-filter: blur(40px)（产品默认 60% 背景）
.glass-scene    场景容器，transform: scale(Z) translateY(...)，只做镜头
.type-layer     字号层：绝对定位、不受 .glass-scene 的 scale 影响（先 scale 后反算，或用独立层）
```

### 2.1 S1 REST（0.00–6.40 · Z=3.6）

```
.scene-1
  .glass-room / .glass-pane
  .s1-cam                镜头
    .s1-line            `$ make check`（12 字 × 86.4 px，--gray @.45）
    .s1-trail            svg：band-halo + band-core（第 0 帧 p=0.82，0.40 s 内死净）
    .s1-cell            86.4×158.4 白方块，translateX 0 → 86.4（3.20 瞬时）
    .s1-tag             `at rest · no frames`（26 px）
    .s1-texture         `no titlebar · bg 60% · 20 pt mono`（24 px @.28，右下 1640,1000）
  .type-layer
    .s1-line-1          `the cursor is instant.`
    .s1-line-2          `the light is not.`
```

```js
const s1 = gm.timeline('.scene-1');
s1.fromTo('.s1-cam',   { scale: 1.000 }, { scale: 1.035, duration: 6.4, ease: 'sine.inOut' }, 0);
s1.fromTo('.s1-line',  { filter: 'blur(0px)' }, { filter: 'blur(3px)', duration: 6.4, ease: 'sine.inOut' }, 0);
s1.fromTo('.s1-cell',  { filter: 'brightness(1.30)' }, { filter: 'brightness(1.00)', duration: 0.95, ease: 'expo.out' }, 0);
tail(s1, '.s1-trail', 0,      { cells: 0.9 });                 // 开局残余，0.40 s 内死净
s1.fromTo('.s1-tag',   { opacity: 0, y: 8 }, { opacity: .45, y: 0, duration: 0.50, ease: 'expo.out' }, 0.90);
s1.to('.s1-tag',       { opacity: 0, y: -6, duration: 0.40, ease: 'power2.in' }, 2.50);
s1.set('.s1-cell',     { x: 86.4 }, 3.20);                    // 0 ms：光标瞬间到位
tail(s1, '.s1-trail', 3.20,   { cells: 1 });                  // 0.220 s
s1.fromTo('.s1-line-1',{ opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.55, ease: 'expo.out' }, 3.80);
s1.fromTo('.s1-line-2',{ opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.55, ease: 'expo.out' }, 5.05);
```

- **三层**：主运动 = 3.20 的那一次跳跃 + 220 ms 余烬；次要素 = 光标方块自身的亮度回落到 1.00（`expo.out` 0.95 s，比主运动更慢、更暗，只在余光里）；环境微动 = 镜头推到 1.035 + 背景那行字慢慢虚掉。
- **可读停顿**：5.60–6.40（0.80 s）两句并置不动。0.40–3.20 的 2.8 s 是"事实型静止"——它本身就是信息（`at rest · no frames`），不是空白。
- **第 0 帧**：屏幕右下 1/3 处一块白方块 + 一条正在死掉的楔形；`$ make check` 的暗字让陌生观众 1 秒内明白"这是终端"（`make check` 正是仓库里测拖尾几何的那条命令）。

### 2.2 S2 TAPER（6.40–14.80 · Z=5.2）

```
.scene-2
  .glass-room / .glass-pane
  .s2-cam
    .s2-cell            124.8×228.8，x=1600
    .s2-trail           band-halo + band-core（4 格 = 499.2 px）
    .s2-silhouette      svg 轮廓：底边 0.86 格、尖端于尾端（chalk 线，--gray）
    .s2-axis            1.5 px 轴线
  .type-layer
    .s2-num             `220 ms`（96 px，--accent）
    .s2-num-rule        横线 96 px
    .s2-op              `0.70`
    .s2-speed           `slowed 10×`
    .s2-sentence        `it narrows, then it's gone.`
```

```js
const s2 = gm.timeline('.scene-2');
s2.set('.s2-cell',      { x: -499.2 }, 8.00);                 // 4 格跳跃，0 ms
tail(s2, '.s2-trail', 8.00, { cells: 4, stretch: 10 });       // 时长 2.2 s，曲线不变
s2.fromTo('.s2-silhouette', { '--dash': 1 }, { '--dash': 0, duration: 0.65, ease: 'power2.out' }, 10.20);
s2.fromTo('.s2-axis',   { opacity: 0 }, { opacity: .25, duration: 0.40, ease: 'power2.out' }, 10.20);
s2.fromTo('.s2-num',    { opacity: 0, y: 12 }, { opacity: .70, y: 0, duration: 0.30, ease: 'expo.out', stagger: 0.03 }, 6.90);
s2.fromTo('.s2-num-rule',{ scaleX: 0 }, { scaleX: 1, duration: 0.55, ease: 'power3.out', transformOrigin: 'left center' }, 7.25);
s2.fromTo(['.s2-op', '.s2-speed'], { opacity: 0 }, { opacity: .60, duration: 0.40, ease: 'power2.out', stagger: 0.15 }, 7.55);
s2.fromTo('.s2-sentence', { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.40, ease: 'expo.out', stagger: 0.045 }, 10.70);
s2.to('.s2-silhouette', { opacity: .10, duration: 0.80, ease: 'power2.in' }, 13.60);
```

- **三层**：主运动 = 2.2 s 的收窄（长度 `power2.in`，视觉上"先塌一半、再慢慢断气"）；次要素 = 白热核同时从 0 虚到 1.6 px（光在玻璃上化开，比长度的收窄更慢一步）；环境微动 = 极缓的一道斜向高光在玻璃上漂过（0.10 → 0，8.4 s `sine.inOut`）。
- **可读停顿**：12.30–14.20（1.9 s），`220 ms` 与那句诗并置；此时画面里没有任何光，只有 chalk 轮廓——最贵的 1.9 秒。
- **收窄的见证**：光死之后轮廓还在，观众才看清"它一直在变窄"，而不是"它在淡出"。轮廓 13.60 压到 .10，把它交给 S3 的刻线。

### 2.3 S3 REACH（14.80–22.40 · Z=2.4）

```
.scene-3
  .glass-room / .glass-pane
  .s3-cam
    .s3-cell            57.6×105.6，x=144.8（全程不动）
    .s3-ruler           1036.8 px 刻线（y=700）
    .s3-tick ×19        2.5×22 px，x = 144.8 + i·57.6
    .s3-crest           6 px 光带波峰（跟随刻度点亮）
    .s3-stop            停笔：2×34 px 竖线于 x=1181.6
  .type-layer
    .s3-num             `18 cells`（96 px，data-count 0→18）
    .s3-sentence        `as far as it follows`
    .s3-caveat          `past this, nothing.`
```

```js
const s3 = gm.timeline('.scene-3');
s3.fromTo('.s3-ruler', { scaleX: 0 }, { scaleX: 1, duration: 0.60, ease: 'power3.out', transformOrigin: 'left center' }, 15.20);
s3.fromTo('.s3-num',   { textContent: 0 }, { textContent: 18, duration: 1.20, ease: 'power2.out' }, 15.70);
s3.fromTo('.s3-tick',  { opacity: 0 }, {
  opacity: [1, .18], duration: 0.32, ease: 'expo.out', stagger: 0.05   // 峰值 1 → 0.10 s 后 0.22 s linear 落到 .18
}, 16.30);
s3.fromTo('.s3-crest', { x: 0 }, { x: 1036.8, duration: 0.90, ease: 'none' }, 16.30);
s3.fromTo('.s3-sentence', { opacity: 0 }, { opacity: 1, duration: 0.45, ease: 'expo.out', stagger: 0.045 }, 17.40);
s3.fromTo('.s3-caveat', { opacity: 0 }, { opacity: .70, duration: 0.45, ease: 'power2.out' }, 19.00);
s3.fromTo('.s3-stop',  { scaleY: 0 }, { scaleY: 1, duration: 0.35, ease: 'power2.out', transformOrigin: 'top center' }, 19.00);
s3.to(['.s3-num', '.s3-sentence', '.s3-caveat'], { opacity: 0, y: -10, duration: 0.35, ease: 'power2.in' }, 21.10);
```

- **三层**：主运动 = 一道 0.90 s 的线性光波从左扫到右，19 个刻度依次亮起再落到 .18（**每一下的生命就是 220 ms——量尺用的就是拖尾自己的定律**）；次要素 = 波峰那道 6 px 光带（比刻度更亮更虚，`blur(8px)`）；环境微动 = 镜头从 2.40 推到 2.52，全程不停。
- **可读停顿**：19.60–21.10（1.5 s）三个信息并置：`18 cells` / `as far as it follows` / `past this, nothing.`
- **它的用处**：这条刻线不是图表，是**留给 S4 的弹药**。它先在画上，S4 再把它一次用完。

### 2.4 S4 STRIKE（22.40–30.60 · Z=3.6）

```
.scene-4              (S3 的 .s3-ruler 以 data-morph="span" 延续，scale 1→1.5，origin left)
  .glass-room / .glass-pane
  .s4-cam
    .s4-measure        1555.2 px 量尺（19 点，.18）
    .s4-origin-ghost   旧位置 86.4×158.4 空心轮廓
    .s4-trail          band-halo + band-core + .fringe
    .s4-bloom          全跨柔光（模糊 26 px 的整条楔形副本）
    .s4-impact         头部 320 px 径向光环
    .s4-cell           白方块，x: 144.8 → 1700（24.20 瞬时）
    .s4-core-flash     1.5 px 白线（--core），只存在 3 帧
  .type-layer
    .s4-line           `that was 220 ms.`
```

```js
const s4 = gm.timeline('.scene-4');
s4.to('.s4-measure',  { scale: 1.5, transformOrigin: 'left center', duration: 0.72, ease: 'expo.inOut' }, 22.40);
s4.to('.scene-4',     { filter: 'brightness(0.82)', duration: 0.50, ease: 'sine.inOut' }, 23.30);
s4.to('.s4-measure',  { opacity: 1, duration: 0.40, ease: 'sine.out' }, 23.30);   // 点 .18 → .30
// —— 23.95–24.20 绝对静止，一行代码都不许有 ——
s4.set('.s4-cell',    { x: 1555.2 }, 24.20);                  // 18 格，0 ms
tail(s4, '.s4-trail', 24.20, { cells: 18, peakBoost: 1 });    // 0.220 s，全片最亮一帧
s4.fromTo('.s4-bloom', { opacity: 0 }, { opacity: .55, duration: 0.06, ease: 'expo.out' }, 24.20);
s4.to('.s4-bloom',     { opacity: 0, duration: 0.35, ease: 'power2.out' }, 24.31);
s4.fromTo('.s4-core-flash', { opacity: .90 }, { opacity: 0, duration: 0.10, ease: 'expo.out' }, 24.20);
s4.fromTo('.s4-impact',{ scale: .60, opacity: .80 }, { scale: 1.25, opacity: 0, duration: 0.20, ease: 'expo.out' }, 24.20);
s4.fromTo('.s4-origin-ghost', { opacity: 0 }, { opacity: .50, duration: 0.06, ease: 'expo.out' }, 24.20);
s4.to('.s4-origin-ghost', { opacity: 0, duration: 0.45, ease: 'power2.out' }, 24.31);
s4.fromTo('.glass-room', { filter: 'brightness(1.00)' }, { filter: 'brightness(1.10)', duration: 0.06, ease: 'expo.out' }, 24.20);
s4.to('.glass-room',   { filter: 'brightness(1.00)', duration: 0.35, ease: 'power2.out' }, 24.31);
s4.to('.s4-measure',   { opacity: 1, duration: 0.55, ease: 'sine.inOut' }, 24.60);  // 用完的刻度闪一下
s4.fromTo('.s4-line',  { opacity: 0 }, { opacity: 1, duration: 0.45, ease: 'expo.out', stagger: 0.05 }, 26.10);
s4.to('.s4-line',      { opacity: 0, y: -8, duration: 0.35, ease: 'power2.in' }, 29.55);
```

- **三层**：主运动 = 24.20 那一帧 + 220 ms 的塌陷；次要素 = 头部 320 px 光环（`expo.out` 0.20 s）、1.5 px 白热核（3 帧）、旧位置的空心轮廓（0.5 s 的"记忆"）、色散 fringe（0.22 s 内归零）；环境微动 = 房间被照亮 10% 再回落、镜头 3 px / 0.18 s 的衰减抖动、全程 3.60→3.66 的推镜。
- **可读停顿**：25.00–26.10（1.1 s）空场——比任何台词都长，让观众自己听见那 220 ms。之后 26.10 才出句子，27.60–29.40 再给 1.8 s 读。
- **诚实**：屏幕上什么都没打出来。光标移动是点击造成的，拖尾是产品唯一的动作——不是"输入演示"，所以不需要内容，也不需要音效。

### 2.5 S5 NAME（30.60–34.00 · Z=1.0）

```
.scene-5
  .glass-room / .glass-pane
  .s5-cam
    .s5-word            `fat`（JetBrains Mono 500 / 200 px / tracking .02em），左缘 x=620，基线 y=620
    .s5-trail           三次 220 ms（480 px 上限内的短楔形，交叠成一条薄光带）
    .s5-cell            120×168 白方块（data-morph="cell" 从 S4 飞来，落位后贴 t 右侧）
  .type-layer
    .s5-tag             `a small X11 terminal`
    .s5-url             `github.com/liyutongzuishuai/fat`
```

```js
const s5 = gm.timeline('.scene-5');
s5.fromTo('.s5-cell', { scale: 1.06 }, { scale: 1.0, duration: 0.12, ease: 'back.out(1.4)' }, 31.30);
[['.s5-f', 0], ['.s5-a', 0.16], ['.s5-t', 0.32]].forEach(([sel, d]) => {
  s5.fromTo(sel, { opacity: 0, y: 30, scale: 1.08 },
                 { opacity: 1, y: 0, scale: 1, duration: 0.30, ease: 'expo.out' }, 31.30 + d);
  s5.set('.s5-cell', { x: 120 }, 31.30 + d);        // 每敲一个字，光标跳 1 格（0 ms）
  tail(s5, '.s5-trail', 31.30 + d, { cells: 1 });   // 3 次 220 ms 交叠 = 一条不断的细光
});
s5.fromTo('.s5-tag', { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.50, ease: 'expo.out' }, 31.95);
s5.fromTo('.s5-url', { opacity: 0, y: 10 }, { opacity: .55, y: 0, duration: 0.40, ease: 'power2.out' }, 32.55);
// 33.40 之后：不调度任何帧。片子在静止里结束，和它开始时一样。
```

- **三层**：主运动 = 三次 0 时长跳跃 + 交叠的 220 ms 余晖（读起来像"这个字是光标写出来的"）；次要素 = 每个字母自己从下方 30 px 升起来（`expo.out` 0.30 s，比光标晚 1 帧）；环境微动 = 1.000→1.012 的呼吸推镜，到 33.40 停。
- **可读停顿**：32.25–34.00（1.75 s）名字 + 一句定位 + 地址并置；最后 0.60 s 真正静止。
- **落地**：名字是终点的唯一主角，光标方块是它旁边的"提示符"——一个终端产品的 logo，就该是它的提示符。

---

## 3 关键静帧（style frames）

**F1 · t = 5.60（S1 停顿处）— "还有余温的黑"**
构图：左下 2/5 是两句 38 px 的灰字（`the cursor is instant.` / `the light is not.`），右上 1/3 是一块 86×158 的纯白方块，方块左侧还挂着一丝几乎看不见的暖边（0.22 s 前那次跳跃的气味）。`$ make check` 被推到 3 px 虚焦、压在 .45，只在第二眼出现。成立理由：**用一块方块和两行小字就把整个产品的世界观说完了**；留白 70%，白只有一处，焦点零争议。

**F2 · t = 11.40（S2 停顿处）— "形还在，光没了"**
构图：右边一块 124×229 的白方块；它左边 499 px 是一条**只有轮廓**的楔形（`--gray` 1 px + 2 px 端点），底边 196 px 高、尖端收成一点；左上 `220 ms` 96 px 蓝、下面一根 96 px 横线，再下面两行 26 px 读表（`0.70` / `slowed 10×`）；右下 38 px 一句诗。成立理由：这是一张**技术图与诗并置**的海报——观众看到的是"一道光的形状"，读到的却是"220 ms"。它也唯一一次把"收窄"这个动词变成可指认的图形。

**F3 · t = 24.27（S4 撞击后 2 帧）— 全片的主海报**
构图：一条从 x=145 长到 x=1700 的水平楔形占满画幅宽度（1555 px），尖端在左、底边在右包住白方块；楔形内部两层（0.34 宽的蓝晕 + 0.60 的细核）；左下角 x≈145 有 0.5 不透明度的空心方块（旧位置）；y=700 那排 19 个蓝点被光压得住；整幅亮度比前后各帧高约 18%。成立理由：**一支关于"余晖"的片子，海报必须就是那道余晖**，而且它的长度正好等于产品参数（18 格），不需要一个字的解释。画幅左右各留 145 / 133 px 的黑，光不触边，贵气就在这里。

---

## 4 实现风险与降级

**风险 1｜半透明玻璃（`backdrop-filter`）在渲染器里可能不生效。**
这是全片质感的地基：产品默认就是 60% 不透明背景，房间必须能被看见。降级顺序：(a) 把 `.glass-room` 的两个色块先 `filter: blur(46px)` 预糊，`.glass-pane` 只用 `rgba(36,36,36,0.60)` 覆盖，放弃 backdrop-filter；(b) 再不行，`.glass-room` 压成一条 12% 不透明度的斜向暖渐变 + 一个更暗的冷渐变，用 `mix-blend-mode: screen` 贴在底色上。**绝不能**在玻璃失效后靠加强发光去补——那会把"贵"变成"电竞"。

**风险 2｜楔形如果改用 CSS（`clip-path` + `scaleX`）会丢掉"收窄"。**
`scaleX` 只会把三角形压短，同时把 blur 横向拉成丝——看起来像扫描线，不像光。这是全片最容易做砸的一处。降级：(a) 首选 SVG 两个多边形逐帧重算（2.0 的代码），完全可复现；(b) 次选：外层 `clip-path: polygon(100% 50%, 0 0, 0 100%)` 固定、内层用一个 1 px 高的 `linear-gradient` 沿轴线缩到 0，靠"尖端永远是一个点"保住收窄感；(c) 兜底：一条带 `mask-image: linear-gradient` 的细光带，但**必须**保留尖端收窄与 0.34/0.60 双带，否则记忆点不成立（一道均匀的横杠是另一个产品）。

**风险 3｜220 ms 在 30 fps 下只有 6.6 帧，容易被"取整"成 7 帧或 8 帧。**
一旦取整，S1/S4/S5 的六次塌陷就不再是同一个长度，全片赖以成立的"同一根线当节拍器"就散了；更糟的是有人会把长度曲线换成 `expo.out`（"更漂亮"），于是光变成滴落。验收点只写两个：(1) 以毫秒驱动，不按帧；(2) t = 起始 + 110 ms 时，长度必须只剩 **25%**、不透明度必须恰好 **0.5**——偏离这两个数就是错。

**另加（低风险但会露拙）**：S4→S5 的 morph 要飞 1080 px，0.72 s 内如果插值在 DOM 上跨了两个不同缩放层，会有一帧"跳尺寸"。降级：让两端的方块在各自场景里都用**屏幕像素**尺寸（86.4×158.4 → 120×168 由 `scale` 补差），并有 `will-change: transform`；再不行就退回 `push-left 0.45 power2.in` + 逐帧对齐位置，牺牲那点"飞过去"的诗意。

---

## 5 自评

| 维度 | 权重 | 自评 | 理由 |
| --- | --- | --- | --- |
| 开场钩子 | 25 | **22** | 第 0 帧就有物：白方块 + 正在死掉的楔形 + `$ make check`，1 秒内交代"这是终端"，3.2 s 内的跳跃给出第一口"刚发生了什么"。扣分：前 3.2 s 只有一块方块，对"看不懂静止"的观众仍有风险，它是靠微标签和推镜撑住的。 |
| 信息准确与密度 | 20 | **15** | 全片零编造：220 ms / 18 cells / 0.70 / 60% / 20 pt 五项与 `config.def.h` 逐字一致，`make check`、无标题栏、X11 均为事实。但密度刻意压低（信息点 6 个：光标瞬时、220 ms、0.70、18 格上限、静止不烧帧、60%+无标题栏+20 pt），Kitty 图形、XIM、无 OpenGL、~7k 行这些全被让给了别的角度。 |
| 运动设计与可实施性 | 25 | **23** | 每拍单一主角；进出曲线都有对比（`expo.out` 进 / `power2.in` 出且短 60%）；五个场景各有 0.8–1.9 s 静止可读；三层齐全；拖尾有唯一一份可复制的实现（含 (1−p)² 与 0.34/0.60 双带）；文案逐字给全。扣分：S2 的 2.2 s 慢放对剪辑节奏是赌博，且慢放里只有"一个东西在变短"，容易读成"卡住了"。 |
| 视觉层级与排版 | 15 | **13** | 每行一个关键词（`instant` / `light` / `gone` / `follows`），accent 只服务"光"一件事（teal 声明弃用）；3 级 + 1 等宽；安全区 x∈[144,1776]。扣分：S3 同时有 `18 cells`、句、`past this, nothing.` 三处文字，虽分居左右，仍是全片最"满"的一屏。 |
| 结尾记忆点 | 10 | **9** | 24.20 的一击不可移植到别的产品（18 格 + 220 ms + 光标瞬时三者同时成立才有一道会用完的光），且结尾名字、定位、地址齐、最后 0.6 s 真静止。扣分：地址字号偏小（26 px @.55），大屏投影上可能读不出。 |
| 产品气质契合 | 5 | **5** | 暗、慢、frameless、只有一个方块在动；没有 SaaS 发布会式的渐变卡片和弹跳 logo。 |

**合计 87 / 100。最弱的一环：信息密度。** 这支片子是一支"感官片"，它把产品的复杂度（C + Xft + XRender、无 OpenGL、Kitty direct-stream 子集、XIM 自愈）全部让给了背景玻璃的质感，只留下一条光。如果评委按"30–40 秒内 5–9 个信息点且能记住三个具体好处"打分，它只完成了一半：让人记住的是**一个感觉**，不是三个卖点。这是我这个角度的结构性代价，不是执行失误——但我知道它值 5 分。
