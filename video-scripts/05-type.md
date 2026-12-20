# 作品 05 · LOUD TYPE, SMALL WINDOW — 一支把 1000 px 的字砸进 700 px 窗口的动态字体片

- **时长 / 分辨率 / fps / 场景数**：37.00 s（1,110 帧）／ 1920×1080 ／ 30 fps ／ 8 个场景
- **logline**：字大到荒谬，窗口小到诚实。
- **色板 tokens**（全部取自 `config.def.h` 的 Foot dark starlight 调色板）
  - `bg` `#242424`（底，全片唯一底色，无渐变背景层）
  - `ink` `#e6e6e6`（正文字/主色）
  - `ink-hi` `#ffffff`（每屏唯一最亮的那一个词）
  - `mute` `#616161`（次要/被否定的词、标尺、键帽）
  - **`accent` `#f62b5a`（红，全片唯一强调色）**
  - 刻意**不用** `#f2affd`（粉）：一支片子只允许一个 accent，红色才配"砸"这个动词。
- **字体与字号阶梯**（3 级 + 1 个等宽）
  - **L1 图形层**（字即图形，可超 200 px，见 §0.3 的合规说明）：`Space Grotesk 700`，tracking `-0.045em`，line-height `0.84`，档位 **300 / 460 / 700 / 1000 px**
  - **L2 语句层**（可读主语，合规 96–200 px）：`Space Grotesk 600`，tracking `-0.02em`，line-height `0.92`，档位 **96 / 152 / 200 px**
  - **L3 说明层**（36–56 px）：`Inter 500 / 600`，tracking `+0.01em`，档位 **36 / 44 / 56 px**
  - **M 等宽**：`JetBrains Mono 500 / 700`，tracking `+0.02em`（数字、命令、URL），档位 **36 / 44 px**
  - 另有**唯一一个非阶梯字号 `26.67 px`**：它不是排版决定，是产品事实（默认 20 pt，按 96 dpi 换算 20 × 96/72 = 26.67 px），只在 §记忆点 出现一次。

---

## 0 设计方向

### 0.1 look
一块 `#242424` 的实心板，上面只有字。没有背景图、没有渐变、没有卡片、没有阴影堆叠。全片唯一的"实体"是第 3 场那个 700×500 的窗口矩形（`rgba(36,36,36,.60)` + 1 px `#f62b5a` 描边），它出现的唯一目的是**给大字当比例尺**。字的所有"质感"来自排版本身：极紧的字距、0.84 的行高、把字母当色块用的负空间。

### 0.2 字系统
- 只有三种角色：**图形字**（L1，撑满画幅、可被裁进遮罩、不承担句子）、**句子**（L2，一定是完整、能独立读懂的一句英文）、**注脚**（L3 + M，给句子补单位、补上下文）。
- 每个 L2 句子落地时，L1 图形字必须已经退场或已缩到 ≤ 1/1.6 倍——**任一帧只有一个主角**。
- 每行最多一个关键词，用三种手法轮换：变暗（`no` 抹成 `#616161`）、变红（`toolkit`）、红色手绘下划线（`7k`）。同一手法不连续用两次。
- 手绘下划线是一条固定 SVG path（`stroke-dashoffset` 描线），S1 出现、S8 原样重绘——全片唯一的"复现图形"，负责收尾呼应。

### 0.3 关于 L1 超过 BRIEF「标题 96–200 px」的处理
BRIEF 第 3 节第 7 条要求标题 96–200 px。本片是动态字体派，L1 那几层字**不是标题，是被当作图像使用的字形**：它们不承担句子（每句可读信息永远由 L2/L3 承担，且 L2 严格 ≤ 200 px、L3 ≥ 36 px）。为避免"超规格"变成"失控"，L1 一律遵守：
1. 每屏最多 1 个 L1 元素；
2. 每屏必有一个 ≤ 200 px 的可读句子或注脚来解释它；
3. L1 的字号由 §0.4 的 `fitText()` 在**构建时**算定，不靠视口溢出兜底。

### 0.4 安全边距与「绝不切字」规则（硬机制）
- 画幅 1920×1080。**安全箱 = 96 px（左右）× 72 px（上下）**，即可用区 **1728 × 936 px**，中心 (960, 540)。
- 所有静止帧的字必须在安全箱内。L1 的准入条件是 `宽 ≤ 1728` 且 `纵向字面框 ≤ 936`。
- 构建时执行一次 `fitText()`（不在时间线里跑，不产生 layout 动画）：
  ```js
  // 构建时执行一次；结果写回 font-size，之后动画只碰 transform/opacity
  document.querySelectorAll('[data-fit]').forEach(el => {
    const maxW = +el.dataset.fit || 1728;          // 可用宽
    el.style.fontSize = el.dataset.size + 'px';    // 先给设计字号
    const w = el.getBoundingClientRect().width;
    if (w > maxW) el.style.fontSize = (el.dataset.size * maxW / w).toFixed(2) + 'px';
  });
  ```
- 下表是**按 Space Grotesk 700 平均字宽 0.55 em、JetBrains Mono 0.60 em、含 tracking 扣减**的预算宽度，实现时以 `fitText()` 实测为准：

| 元素 | 设计字号 | 字符数 | 预算宽 | 左右余量 | 判定 |
|---|---|---|---|---|---|
| `fat`（S1/S3） | 1000 | 3 | ≈1560 | 180 / 180 | ✓ 最宽处 |
| `no GUI toolkit.` | 200 | 15 | ≈1484 | 218 / 218 | ✓ |
| `7k lines of C.` | 200 | 14 | ≈1484 | 218 / 218 | ✓ |
| `no animation frames` | 152 | 19 | ≈1530 | 195 / 195 | ✓ |
| `candidates follow` | 152 | 17 | ≈1369 | 275 / 275 | ✓ |
| `32 MiB` / `1,000`（等宽） | 460 | 6 / 5 | 1656 / 1380 | 132 / 270 | ✓ 全片最紧的一格 |
| `github.com/liyutongzuishuai/fat` | 36（M） | 31 | 670 | — | ✓ |

- **入场位移不许破坏边距**：所有进场位移（≤ 260 px 横向、≤ 220 px 纵向）都在 0.28–0.34 s 内完成，且起点被场景容器的 `overflow: hidden` 遮罩裁掉——运动中不可读，不计入"静止构图"；静止帧一律回到安全箱内。这是"字出画"和"字飞入"的区别。
- 落地不做 `translateY` 的 overshoot（会顶出上边距），改为 `scale` 到 1.012 再回 1（视觉上同样是"砸下去弹一下"，但不改变占位框）。

### 0.5 运动语言
- 进：`expo.out` 0.28–0.34 s（减速落地，有重量）。
- 出：主角一律 `power2.in` **0.11–0.13 s，恒为对应进场时长的 0.32–0.39**，即比进场短 **61–68%**（BRIEF 要求 60–70%）；次级元素允许慢一点擦掉（0.14 s），因为它不承担节拍。
- 换字永远是"擦除/推走/甩镜"，**没有一次纯 `opacity` 淡出**——静音环境下淡出等于信息蒸发。
- 三拍呼吸：`落字（0.30 s）→ 静止（0.48–1.12 s）→ 换字（0.12 s）`。全片静止时长按场递增（0.48 → 1.12），第 3 场记忆点破格给到 **2.20 s**。
- 每个英雄动作三层：主运动（字砸进来）＋ 卖感觉（`blur(8px)→0`、落地 `scale` 回弹、红色撞击细线）＋ 环境微动（`#242424` 上一团 8–14% 的红色辉光以 3–4 s 周期缓漂，以及全片 1.000→1.006 的极慢推镜）。

### 0.6 声音策略（无音轨）
没有音乐，所以节奏必须由"字的时间戳"承担。三条替代方案：
1. **等宽字体当鼓点**：所有数字/命令用 JetBrains Mono，机械的字距密度本身产生节拍感；数字逐位打进而不是整块淡入。
2. **空格即休止符**：三处刻意留纯 `#242424` 黑拍——S2→S3 约 0.14 s、S4→S5 约 0.14 s、S7→S8 精确 0.20 s（29.80–30.00）；其余切场是「贴合」（前一记退场最后一帧即切场第一帧），不额外留白。黑拍就是没有音轨时的换气记号。
3. **红色=重音**：每一次 `accent` 出现都落在重音位置——① S1 手绘下划线 ② S2 `GUI toolkit` ③ S2 `7k` 短下划线 ④ S3 窗框 1 px ⑤ S4 内联图块 ⑥ S5 拖尾 ⑦ S6 `0.5` ⑧ S7 `XIM` ⑨ S8 下划线重绘 ⑩ S8 仓库地址。全片 10 次，平均 3.7 s 一次——这就是没有音轨的节拍器。除此之外全片只有 `#e6e6e6` / `#ffffff` / `#616161`。

---

## 1 分镜表

| # | 起止(s) | 画面（谁在屏上、什么层级） | 屏上文字（逐字） | 运动（元素 → 属性 → 时长 → easing） | 出场转场 |
|---|---|---|---|---|---|
| 1 | 0.00–2.90 | 满屏只有 `fat`（L1 1000 px，占画幅 81% 宽）；红色手绘下划线在下；左下角一枚 `v0.2.1` 注脚。层级：L1 ≫ 注脚 | `fat` ／ `v0.2.1` | `fat` 从 `y:-180` + `blur(8px)` → 0，0.34 s `expo.out`；下划线 `draw` 0.30 s `power2.out`（t=0.55）；注脚 `data-type` 0.25 s（t=1.15） | `push-left 0.24 expo.out`；`fat` 先 `power2.in 0.13` 向左滑出 |
| 2 | 2.90–6.20 | 同一位置三次换句，每次一句 L2 200 px，只有一行；每句一个关键词 | ① `no OpenGL.` ② `no GUI toolkit.` ③ `7k lines of C.` | ① 从 `x:-140` 0.30 s `expo.out` ② 从 `y:+150` 0.30 s `expo.out` ③ 从 `x:+160` 0.30 s `expo.out`；每句退场 `power2.in 0.11` | `push-left 0.22 expo.out`；③ 6.09 退净，留约 0.14 s 黑拍 |
| 3 | 6.20–11.40 | **记忆点**。`fat` 再次 1000 px 撑满 → 0.42 s 内缩成 26.67 px，缩进一个 700×500 的窗口矩形里；窗下方两行注脚 | `fat` → `700 × 500 px.` ／ `the whole window.` | `fat` 从 `y:-180` 0.34 s `expo.out`；`translate(-307px,-216px) scale(0.02667)` 0.42 s `power3.inOut`（t=7.00）；窗口 `opacity 0→1` + `scale 1.06→1` 0.40 s `sine.out`；窗框描线 0.30 s（t=7.45）；落地 `scale 1.012→1` 0.22 s `back.out(1.6)` | `zoom-through 0.55 power3.inOut` + `data-morph="win"`（window 从 700 px 长到满幅） |
| 4 | 11.40–15.60 | 一个满幅终端窗口（伪造 UI，无标题栏）：顶部一行等宽命令，一块红色渐变"内联图片"，图下方三枚等宽标签；主句 `32 MiB` 压在中央 | `$ kitten icat --transfer-mode=stream ./image.png` ／ `PNG · RGB · RGBA` ／ `32 MiB` ／ `image cache, capped` ／（灰）`no disk transfer, no shared memory` | 命令 `data-type` 0.50 s；图块 `scale .96→1 + opacity` 0.26 s `back.out(1.6)`；三枚标签 `stagger 0.07` 各 0.24 s `expo.out`；`32 MiB` 从 `y:+170` 0.30 s `expo.out` | `whip-left 0.22 power2.inOut`；次级元素先 `power2.in 0.14` 擦掉，主角后走 |
| 5 | 15.60–20.40 | 三枚等宽巨数依次占满中央（460 px），下方一条 18 格标尺；最后一句 L2 152 px 两行，标尺上一个白光标跳一次、拖尾 220 ms 长 | ① `220 ms` ② `18 cells` ③ `0.70 opacity` ④ 条 `<220 ms · 18 cells · 0.70>` ⑤ `no animation frames` ／ `at rest.` | 数字从 `y:+220` / `x:-180` / `y:+180` 各 0.30 s `expo.out`，退场 `power2.in 0.11–0.12`；拖尾 11 格 `opacity .70→.15` + `scaleY 1→.55`，`stagger 0.0125`，总 0.22 s；主角从 `y:+140` 0.32 s `expo.out` | `push-left 0.22 expo.out` |
| 6 | 20.40–24.60 | 三次换数据，每次一个等宽巨数 + 一行注脚；`0.5` 那拍多一排键帽；右下角一块 60% 透明方块当"不透明度"的实物证明 | ① `60%` ／ `default background opacity` ② `20 pt` ／ `BitstromWera Nerd Font Mono` ③ `0.5` ／ `pt per press` ／ `Ctrl +` `Ctrl -` `Ctrl 0` | 数字各从 `y:+200` 0.30 s `expo.out`；注脚 `y:+24` 0.25 s `expo.out`；键帽 `stagger 0.06` 各 0.20 s `power3.out`；退场 `power2.in 0.11–0.12`；`60%` 透明度方块 `opacity 0→1` 0.5 s `sine.out` | `wipe-left 0.26`；与下一场贴合（不留白） |
| 7 | 24.60–30.00 | 三次换数据；最后一拍是 L2 152 px 两行 + 一个小光标和跟着它走的候选框（伪造 IME） | ① `1,000` ／ `lines of scrollback` ／ `Shift + PageUp / PageDown` ② `XIM` ／ `fcitx5 · ibus` ／ `XMODIFIERS, only if unset` ③ `candidates follow` ／ `the caret.` ／ 候选条 `fa` `fat` `fate` | 各 0.28–0.30 s `expo.out`；注脚 `stagger 0.06`；光标三次跳跃各 `0.02 s` 硬切，候选框 `x/y` 每跳后 0.05 s `expo.out` 跟随；主角 `power2.in 0.12` 退场 | `whip-left 0.26 power2.inOut`；留 0.20 s 黑拍 |
| 8 | 30.00–37.00 | logo 定格：左侧 `fat`（L1 300 px）+ 红色手绘下划线原样重绘；右侧/下方三行定位语；底部一行等宽仓库地址与 `MIT/X` | `fat` ／ `small window.` ／ `inline images.` ／ `no frames at rest.` ／ `github.com/liyutongzuishuai/fat` ／ `MIT/X` | `fat` 从 `x:-260` 0.34 s `expo.out`；下划线 `draw` 0.34 s `power2.out`；三行定位语 `stagger 0.08` 各 0.30 s `expo.out`；URL `data-type` 0.30 s；全组 4.6 s `scale 1.000→1.006` `sine.inOut` | 无出场，末尾 1.20 s 完全静止（可无缝循环到第 0 帧） |

### 7 秒记忆点 · THE SHRINK（单独成段）

**6.44 s → 7.42 s，`fat` 从 1000 px 缩到 26.67 px。**

第 0 帧那个撑满 81% 画幅、沉甸甸的 `fat`，在第 6.44 秒被第二次砸上屏（观众以为这只是一次复读）。第 7.00 秒它开始缩——没有旋转、没有模糊、没有变形，就是一次干净的 `translate(-307px,-216px) scale(0.02667)`，0.42 s `power3.inOut`，同时它身后浮出一块 `700×500`、60% 不透明、红色 1 px 描边的窗口矩形。落地 7.42 s 后全屏只剩这一个 700×500 的小窗和里面那个几乎看不清的 `fat`（正好是产品的默认字号 26.67 px），四周是 610 px（左右）/ 290 px（上下）的纯黑留白，**静止 2.20 s**。

为什么记得住：它把"名字叫 fat"和"窗口其实 700×500"这两件事压缩成一次**尺度的暴力**——观众亲眼看着"大"变"小"，而不是被告知。全片只用这一个梗，不解释、不谐音、不出现原词，PG 且只有一次。这一格同时是海报（见 §3 静帧 A）。

---

## 2 逐场景实现说明

约定：本文所有时间均为**绝对秒**（片头 = 0.00）；若实现按场景切分，减去 §1 表中的场景起点即可。场景容器统一 `overflow: hidden; position: absolute; inset: 0; background: var(--bg)`。

### 通用 DOM 骨架与全局层

```html
<div class="film" data-sequence>
  <div class="amb">              <!-- 环境层：一团红色辉光，全片漂移，opacity .08–.14 -->
    <div class="amb-glow"></div>
  </div>
  <section id="s1" class="scene" data-transition="push-left 0.24 expo.out"> … </section>
  …
</div>
```
- `.amb-glow`：`radial-gradient(circle, #f62b5a, transparent 70%)`，1280×1280，`filter: blur(80px)`，`opacity:.10`，全片 `x/y` 各以 3.8 s / 5.2 s 周期缓漂 ±90 px（`sine.inOut`，无限循环）。
- 全片推镜：`.film { scale: 1.000 → 1.006 }`，37 s，`sine.inOut`，单条 timeline 常驻。

---

### 场景 1 — HOOK：`fat`（0.00–2.90）

```html
<section id="s1" class="scene">
  <h1 class="w-fat" data-fit="1728" data-size="1000">fat</h1>
  <svg class="u" viewBox="0 0 600 40" preserveAspectRatio="none" aria-hidden="true">
    <path class="u-path" pathLength="1" d="M4 28 C120 12,260 34,380 20 S540 30,596 16"
          stroke="var(--accent)" stroke-width="8" fill="none" stroke-linecap="round"/>
  </svg>
  <p class="tag mono" data-type>v0.2.1</p>
</section>
```

| 词 | t_in | 起始偏移 | 字号 | 字重 | 字距 | easing / 时长 | 停留 | 退场 |
|---|---|---|---|---|---|---|---|---|
| `fat` | 0.00 | `y:-180px`, `blur(8px)`, `opacity:0` | 1000 | 700 | `-0.045em` | `expo.out` / 0.34 s | 0.34 → 2.53（2.19 s，含下划线动作） | `translateX(-180px) scale(1.02)`，`power2.in` 0.13 s（2.53–2.66） |
| 红线 | 0.55 | `stroke-dashoffset:1` | — | — | — | `power2.out` / 0.30 s | 至 2.66 | 随 `fat` 一起被 push-left 带走 |
| `v0.2.1` | 1.15 | `opacity:0`（打字机逐字） | 36 | 500 | `+0.02em` | `steps` `data-type` / 0.25 s | 至 2.66 | 同场推出 |

```js
const t1 = gm.timeline('#s1');
t1.from('.w-fat', { y:-180, opacity:0, filter:'blur(8px)', duration:0.34, ease:'expo.out' }, 0);
t1.from('.u',     { scaleX:0.2, transformOrigin:'50% 50%', opacity:0, duration:0.18, ease:'power2.out' }, 0.50);
t1.to('.u-path',  { draw:1, duration:0.30, ease:'power2.out' }, 0.55);   // 描线
t1.from('.tag',   { opacity:0, duration:0.10, ease:'linear' }, 1.15);    // 字宽由 data-type 逐字展开
t1.to('.w-fat',   { x:-180, scale:1.02, duration:0.13, ease:'power2.in' }, 2.53);
```
- **三层**：主 = `fat` 砸落；次 = `blur(8→0)` + 落地后 `scale 1→1.008→1` 的 0.18 s 回弹 + 红色手绘线从中线向两侧描出；环境 = 红色辉光缓漂 + 极慢推镜。
- **可读停顿**：0.34–2.53 s（2.19 s，全片第二长的单字停留——标题必须被读完）。
- 第 0 帧即为钩子：`fat` 已在运动第一帧，观众看不到"空白画幅"。

---

### 场景 2 — 三个否定（2.90–6.20）

```html
<section id="s2" class="scene" data-transition="push-left 0.22 expo.out">
  <div class="slot" data-cuts>            <!-- 同一占位框，三句轮流使用 -->
    <p class="ln"><span class="dim">no</span> OpenGL.</p>
    <p class="ln"><span class="dim">no</span> <span class="accent">GUI toolkit</span>.</p>
    <p class="ln"><span class="u-inline">7k</span> lines of C.</p>
  </div>
</section>
```

| 词 | t_in | 起始偏移 | 字号 | 字重 | 字距 | easing / 时长 | 停留 | 退场 |
|---|---|---|---|---|---|---|---|---|
| `no OpenGL.` | 3.14 | `x:-140px`, `opacity:0` | 200 | 600 | `-0.02em` | `expo.out` / 0.30 s | 0.46 s（3.44–3.90） | `y:-90px, opacity:0`，`power2.in` 0.11 s |
| `no GUI toolkit.` | 3.93 | `y:+150px`, `opacity:0` | 200 | 600 | `-0.02em` | `expo.out` / 0.30 s | 0.48 s（4.23–4.71） | `y:-80px, opacity:0`，`power2.in` 0.11 s |
| `7k lines of C.` | 4.85 | `x:+160px`, `opacity:0` | 200 | 600 | `-0.02em` | `expo.out` / 0.30 s | 0.62 s（5.15–5.77） | `y:-70px, opacity:0`，`power2.in` 0.12 s（5.97–6.09） |

```js
const t2 = gm.timeline('#s2');
t2.from('.ln:nth-child(1)', { x:-140, opacity:0, duration:0.30, ease:'expo.out' }, 3.14);
t2.to  ('.ln:nth-child(1)', { y:-90, opacity:0, duration:0.11, ease:'power2.in' },  3.90);
t2.from('.ln:nth-child(2)', { y: 150, opacity:0, duration:0.30, ease:'expo.out' }, 3.93);
t2.to  ('.ln:nth-child(2)', { y:-80, opacity:0, duration:0.11, ease:'power2.in' },  4.71);
t2.from('.ln:nth-child(3)', { x: 160, opacity:0, duration:0.30, ease:'expo.out' }, 4.85);
t2.to  ('.ln:nth-child(3)', { y:-70, opacity:0, duration:0.12, ease:'power2.in' },  5.97);
```
- 关键词：`no` 抹成 `#616161` / `GUI toolkit` 上 `#f62b5a` / `7k` 上一条 36×6 px 的红色短线（SVG，`draw` 0.18 s）。三种手法不重复。
- **三层**：主 = 换句（同一占位框里三词轮流）；次 = 上一句的残影——0.06 s 内 `scale .98` 随 `opacity` 一起走，制造"擦掉重写"的板擦感；环境 = 红色辉光缓漂（本场不放任何横扫闪光，越干净越快）。
- **可读停顿**：0.46 / 0.48 / 0.62 s（最快的一段，但仍 ≥ 0.4 s）。
- 5.97–6.20 是 0.23 s 的清场带（前 0.11 s 字退场、后 0.12 s 纯 `#242424`）；S3 那记 1000 px 要到 6.44 s 才落下——这一拍的空白就是全片最响的一记鼓。

---

### 场景 3 — THE SHRINK（6.20–11.40）★ 记忆点

```html
<section id="s3" class="scene" data-transition="push-left 0.22 expo.out">
  <div class="win" data-morph="win">        <!-- 700×500，居中 (960,540) -->
    <span class="w-fat-sm">fat</span>
    <svg class="win-edge" viewBox="0 0 700 500" preserveAspectRatio="none" aria-hidden="true">
      <path class="win-path" pathLength="1" d="M2 2 H698 V498 H2 Z"
            stroke="var(--accent)" stroke-width="1" vector-effect="non-scaling-stroke" fill="none"/>
    </svg>
  </div>
  <h1 class="w-fat-lg" data-fit="1728" data-size="1000">fat</h1>
  <p class="cap mono">700 × 500 px.</p>
  <p class="cap2">the whole window.</p>
</section>
```

几何（写死，勿用 calc 猜）：
- 窗口：`left:610px; top:290px; width:700px; height:500px;`（即 700×500 logical pixels，`decorations = 0`、`borderpx = 0` → 无标题栏、无边框，仅 1 px `#f62b5a` 描边 + `box-shadow: 0 40px 120px rgba(0,0,0,.55)`），`background: rgba(36,36,36,.60)`。
- 大 `fat`：中心 (960,540)；缩小终点 = 窗口文本起点 (634, 334)，字心 ≈ (653, 324)。
  → `transform: translate(-307px, -216px) scale(0.02667)`；`scale` 里 `26.67/1000 = 0.026667`（20 pt @96 dpi）。

| 词 | t_in | 起始偏移 | 字号 | 字重 | 字距 | easing / 时长 | 停留 | 退场 |
|---|---|---|---|---|---|---|---|---|
| `fat`（大） | 6.44 | `y:-180px`, `blur(6px)`, `opacity:0` | 1000 | 700 | `-0.045em` | `expo.out` / 0.34 s | **0.22 s**（6.78–7.00，故意短：不给你欣赏） | 不是退出，是**缩进去**（下一条） |
| ↳ 缩放 | 7.00 | `translate(0,0) scale(1)` | 1000→26.67 | 700 | `-0.045em` | `power3.inOut` / **0.42 s** | 落定后 2.20 s 静止（7.42–9.20 与 9.20–11.40 连着，共 3.98 s 内无新元素） | 由 S4 的 morph 接着推走 |
| `.win` 窗口 | 7.00 | `opacity:0`, `scale:1.06` | — | — | — | `sine.out` / 0.40 s | 至 11.40 | morph 长成满幅（S4） |
| 窗框描线 | 7.45 | `stroke-dashoffset:1` | 1 px | — | — | `power2.out` / 0.30 s | 同上 | 同上 |
| `700 × 500 px.` | 8.44 | `y:+26px`, `opacity:0` | 44（M） | 500 | `+0.02em` | `expo.out` / 0.26 s | 至 11.40 | morph 带走 |
| `the whole window.` | 8.86 | `y:+26px`, `opacity:0` | 44（L3） | 500 | `+0.01em` | `expo.out` / 0.26 s | 至 11.40 | 同上 |

```js
const t3 = gm.timeline('#s3');
t3.from('.w-fat-lg', { y:-180, opacity:0, filter:'blur(6px)', duration:0.34, ease:'expo.out' }, 6.44);
// 记忆点：一次干净的尺度变换，transform-origin 50% 50%
t3.to  ('.w-fat-lg', { x:-307, y:-216, scale:0.026667, duration:0.42, ease:'power3.inOut' }, 7.00);
t3.from('.win',      { opacity:0, scale:1.06, duration:0.40, ease:'sine.out' }, 7.00);
t3.to  ('.win',      { scale:1.012, duration:0.11, ease:'back.out(1.6)' }, 7.42);  // 落地回弹
t3.to  ('.win',      { scale:1.000, duration:0.11, ease:'sine.out' },      7.53);
t3.to  ('.win-path', { draw:1, duration:0.30, ease:'power2.out' },         7.45);
t3.from('.cap',      { y:26, opacity:0, duration:0.26, ease:'expo.out' },  8.44);
t3.from('.cap2',     { y:26, opacity:0, duration:0.26, ease:'expo.out' },  8.86);
```
- `.w-fat-sm`（26.67 px 的真元素）在 7.42 s 前 `opacity:0`，7.42 s 起 `opacity:1`，与缩放后的大字做 2 帧交叉——避免大字被 `scale(0.0267)` 采样成糊块（见 §4 风险 2）。
- **三层**：主 = 尺度暴力；次 = 窗口 60% 透视背景（背后的红色辉光被 60% 的窗玻璃压暗，肉眼能看出"它能透"）+ 窗框描线 + 落地回弹；环境 = 辉光缓漂（此刻它是唯一动的东西）。
- **可读停顿**：7.42–11.40，其中 7.42–8.40 是"什么都不加"的纯静止（0.98 s），8.44 起两行注脚落下，9.20–11.40 全静止 2.20 s。
- 构图：窗口占画面 36.5% × 46.3%（700/1920、500/1080），左右各留 610 px、上下各留 290 px 的纯 `#242424` —— 这是全片"空"得最狠的一格，也是最能当海报的一格。

---

### 场景 4 — 内联图片（11.40–15.60）

```html
<section id="s4" class="scene" data-transition="zoom-through 0.55 power3.inOut">
  <div class="win full" data-morph="win">        <!-- 1728×936，居中 -->
    <p class="cmd mono" data-type>$ kitten icat --transfer-mode=stream ./image.png</p>
    <div class="img"></div>                      <!-- 640×360 红色渐变块 -->
    <p class="chips mono"><span>PNG</span><span>·</span><span>RGB</span><span>·</span><span>RGBA</span></p>
    <p class="note mono">no disk transfer, no shared memory</p>
  </div>
  <p class="hero num" data-fit="1728" data-size="460">32 MiB</p>
  <p class="hero-cap">image cache, capped</p>
</section>
```

| 词 | t_in | 起始偏移 | 字号 | 字重 | 字距 | easing / 时长 | 停留 | 退场 |
|---|---|---|---|---|---|---|---|---|
| `.win` morph | 11.40 | 700×500 → 1728×936 | — | — | — | `power3.inOut` / 0.55 s | 至 15.24 | 甩镜带走 |
| `$ kitten icat …` | 12.05 | 逐字 `data-type` | 36（M） | 500 | `+0.02em` | `linear` / 0.50 s | 至 14.95 | `power2.in 0.14 s` |
| `.img` 图块 | 12.60 | `scale:.96`, `opacity:0` | — | — | — | `back.out(1.6)` / 0.26 s | 至 15.24，期间 `scale 1→1.02` 4 s `sine.inOut` | 随主角甩出 |
| `PNG` `·` `RGB` `·` `RGBA` | 13.05 | `y:+18px`, `opacity:0`，`stagger .07` | 36（M） | 500 | `+0.02em` | `expo.out` / 0.24 s | 至 14.95 | `power2.in 0.14 s`（14.95–15.09） |
| `32 MiB` | 13.80 | `y:+170px`, `opacity:0` | 460（M） | 700 | `-0.02em` | `expo.out` / 0.30 s | **1.03 s**（14.10–15.13） | `y:-60px, opacity:0`，`power2.in` 0.11 s（15.13–15.24） |
| `image cache, capped` | 14.20 | `y:+22px`, `opacity:0` | 44（L3） | 500 | `+0.01em` | `expo.out` / 0.24 s | 至 15.13 | 同上 |
| `no disk transfer, no shared memory` | 14.30 | `opacity:0` | 36（M） | 500，色 `#616161` | `+0.02em` | `sine.out` / 0.30 s | 至 15.13 | 同上 |

```js
const t4 = gm.timeline('#s4');
// .win 的形变由 data-morph="win" + S3→S4 的切场接管：700×500 → 1728×936
const start = 11.95;                                  // morph 结束后
t4.from('.cmd',   { opacity:0, duration:0.02, ease:'none' }, start + 0.05);        // 逐字展开交给 data-type（0.50 s）
t4.from('.img',   { scale:0.96, opacity:0, duration:0.26, ease:'back.out(1.6)' }, 12.60);
t4.from('.chips span', { y:18, opacity:0, duration:0.24, ease:'expo.out', stagger:0.07 }, 13.05);
t4.from('.hero',  { y:170, opacity:0, duration:0.30, ease:'expo.out' }, 13.80);
t4.from('.hero-cap', { y:22, opacity:0, duration:0.24, ease:'expo.out' }, 14.20);
t4.to  ('.cmd, .chips', { opacity:0, duration:0.14, ease:'power2.in' }, 14.95);
t4.to  ('.hero, .hero-cap, .note', { y:-60, opacity:0, duration:0.11, ease:'power2.in' }, 15.13);
```
- **三层**：主 = `32 MiB` 砸进画幅中央；次 = 命令行的打字机光标 + 图块 4 s 的 0.02 缓推 + 三枚标签的 70 ms 阶梯；环境 = 窗口内极淡的 `#616161` 行基线（`opacity .06`）。
- **可读停顿**：14.10–15.13（1.03 s），此时屏上只剩 `32 MiB` 一句 —— 次级信息（命令与标签）已提前 0.18 s 撤走（"进出对比"）。
- 灰字 `no disk transfer, no shared memory` 是**诚实边界**，故意用 `#616161` 而不是白色：它是事实，不是卖点。

---

### 场景 5 — 拖尾与静止（15.60–20.40）

```html
<section id="s5" class="scene" data-transition="push-left 0.22 expo.out">
  <div class="ruler">                              <!-- 18 格，每格 64×56，gap 8 -->
    <i class="cell"></i> × 18
    <i class="cursor"></i>                <!-- 白色方块光标：位置硬切，立即到位 -->
  </div>
  <p class="n n-a num" data-fit="1728" data-size="460">220</p><span class="u1 mono">ms</span>
  <p class="n n-b num" data-fit="1728" data-size="700">18</p>  <span class="u2 mono">cells</span>
  <p class="n n-c num" data-fit="1728" data-size="460">0.70</p><span class="u3 mono">opacity</span>
  <p class="strip mono">220 ms · 18 cells · 0.70</p>
  <p class="hero2" data-size="152">no animation frames</p>
  <p class="hero2b" data-size="152">at rest.</p>
</section>
```

| 词 | t_in | 起始偏移 | 字号 | 字重 | 字距 | easing / 时长 | 停留 | 退场 |
|---|---|---|---|---|---|---|---|---|
| `220` + `ms` | 15.86 | `y:+220px`, `opacity:0`；`ms` 迟到 0.06 s，`x:+40px` | 460 / 44（M） | 700 / 500 | `-0.02em` / `+0.02em` | `expo.out` / 0.32 s | 0.60 s（16.18–16.78） | `scale:.94, y:-60px, opacity:0`，`power2.in` 0.12 s |
| `18` + `cells` | 16.94 | `x:-180px`；`cells` `x:+40px` | 700 / 44 | 700 / 500 | 同上 | `expo.out` / 0.30 s | 0.56 s（17.24–17.80） | `power2.in` 0.11 s |
| `0.70` + `opacity` | 17.95 | `y:+180px` | 460 / 44 | 700 / 500 | 同上 | `expo.out` / 0.30 s | 0.48 s（18.25–18.73） | `power2.in` 0.12 s |
| `220 ms · 18 cells · 0.70` | 18.77 | `data-type`，`y:196` | 36（M） | 500 | `+0.02em` | `linear` / 0.26 s | 至 20.16 | 随场推走 |
| `no animation frames` | 18.92 | `y:+140px`, `opacity:0` | 152 | 600 | `-0.02em` | `expo.out` / 0.32 s | **0.80 s**（19.24–20.04） | `y:-50px, opacity:0`，`power2.in` 0.12 s（20.04–20.16） |
| `at rest.` | 19.00 | `y:+140px`, `opacity:0`，`delay .08` | 152 | 600 | `-0.02em` | `expo.out` / 0.32 s | 同上 | 同上 |
| 拖尾（11 格） | 19.32 | 起始 `opacity` 由 CSS 预设 0.70 → 0.10（越远越淡），`scaleY:1` | 格 64×56 | — | — | `power2.out` / 0.22 s，**11 格同起、不 stagger**（总时长必须正好 220 ms） | — | 19.54 归零 |

```js
const t5 = gm.timeline('#s5');
t5.from('.n-a', { y:220, opacity:0, duration:0.32, ease:'expo.out' }, 15.86);
t5.from('.u1',  { x:40,  opacity:0, duration:0.24, ease:'expo.out' }, 15.92);
t5.to  ('.n-a, .u1', { y:-60, scale:0.94, opacity:0, duration:0.12, ease:'power2.in' }, 16.78);
t5.from('.n-b', { x:-180, opacity:0, duration:0.30, ease:'expo.out' }, 16.94);
t5.from('.u2',  { x:40,   opacity:0, duration:0.24, ease:'expo.out' }, 17.00);
t5.to  ('.n-b, .u2', { y:-60, scale:0.94, opacity:0, duration:0.11, ease:'power2.in' }, 17.80);
t5.from('.n-c', { y:180, opacity:0, duration:0.30, ease:'expo.out' }, 17.95);
t5.from('.u3',  { x:40,  opacity:0, duration:0.24, ease:'expo.out' }, 18.01);
t5.to  ('.n-c, .u3', { y:-60, scale:0.94, opacity:0, duration:0.12, ease:'power2.in' }, 18.73);
t5.from('.hero2',  { y:140, opacity:0, duration:0.32, ease:'expo.out' }, 18.92);
t5.from('.hero2b', { y:140, opacity:0, duration:0.32, ease:'expo.out' }, 19.00);
// 光标瞬移 + 拖尾 220 ms（= 6.6 帧；用 stagger 而非逐帧）
t5.to  ('.cursor', { x:11*72, duration:0.02, ease:'none' }, 19.32);        // 光标立即到位：0.02 s 硬切
t5.to  ('.ruler .cell', { opacity:0.15, scaleY:0.55, duration:0.22, ease:'power2.out' }, 19.32);  // 11 格同起
t5.to  ('.hero2, .hero2b, .strip', { y:-50, opacity:0, duration:0.12, ease:'power2.in' }, 20.04);
```
- **三层**：主 = 三枚数字的连击；次 = 44 px 单位词 60 ms 迟到 + 数字退场时的 `scale .94` 收缩；环境 = 18 格标尺 `opacity .10→.14` 的 3 s 呼吸。
- **可读停顿**：0.60 / 0.56 / 0.48 s（数字），0.80 s（结论句）。这是全片唯一"数字三连"的段落，节奏靠 `0.60 → 0.56 → 0.48` 的递减加速，为结论句蓄力。
- 关键：拖尾的 11 格**同时起、同时到 0.22 s**，阶梯感由起始 `opacity`（0.70/0.62/0.53/…/0.10）承担，而不是 `stagger`——一上 `stagger` 总时长就会超过 220 ms，事实就错了。也绝不逐帧（30 fps 下 220 ms = 6.6 帧，逐帧必错）。

---

### 场景 6 — 默认值（20.40–24.60）

```html
<section id="s6" class="scene" data-transition="wipe-left 0.26">
  <div class="beat1">
    <p class="n num" data-fit="1728" data-size="460">60%</p>
    <p class="cap">default background opacity</p>
  </div>
  <div class="fog-glow"></div>            <!-- 640×360 纯 #f62b5a 径向块，right:120px; bottom:96px -->
  <div class="fog"></div>                 <!-- 同位置，rgba(36,36,36,.60)，盖在 .fog-glow 上 -->
  <div class="beat2">
    <p class="n num" data-fit="1728" data-size="460">20 pt</p>
    <p class="cap mono">BitstromWera Nerd Font Mono</p>
  </div>
  <div class="beat3">
    <p class="n num accent" data-fit="1728" data-size="460">0.5</p>
    <p class="cap">pt per press</p>
    <p class="keys mono"><kbd>Ctrl +</kbd><kbd>Ctrl -</kbd><kbd>Ctrl 0</kbd></p>
  </div>
</section>
```

| 词 | t_in | 起始偏移 | 字号 | 字重 | 字距 | easing / 时长 | 停留 | 退场 |
|---|---|---|---|---|---|---|---|---|
| `60%` | 20.46 | `y:+200px`, `opacity:0` | 460（M） | 700 | `-0.02em` | `expo.out` / 0.30 s | 0.74 s（20.78–21.52） | `power2.in 0.12 s` |
| `.fog-glow` + `.fog` | 20.60 | `opacity:0`（两者同起） | 640×360 | — | — | `sine.out` / 0.50 s | 至 21.52 | 随数字退场 |
| `default background opacity` | 20.88 | `y:+24px`, `opacity:0` | 44（L3） | 500 | `+0.01em` | `expo.out` / 0.25 s | 至 21.52 | 同上 |
| `20 pt` | 21.70 | `x:-160px`, `opacity:0` | 460（M） | 700 | `-0.02em` | `expo.out` / 0.28 s | 0.74 s（21.98–22.72） | `power2.in 0.11 s` |
| `BitstromWera Nerd Font Mono` | 21.96 | `y:+20px`, `opacity:0` | 36（M） | 500 | `+0.02em` | `expo.out` / 0.24 s | 至 22.72 | 同上 |
| `0.5` | 22.90 | `y:+200px`, `opacity:0` | 460（M） | 700 | `-0.02em` | `expo.out` / 0.28 s | 1.05 s（23.18–24.23） | `power2.in 0.11 s`（24.23–24.34） |
| `pt per press` | 23.00 | `y:+22px`, `opacity:0` | 44（L3） | 500 | `+0.01em` | `expo.out` / 0.24 s | 至 24.23 | 同上 |
| `Ctrl +` `Ctrl -` `Ctrl 0` | 23.10 | `y:+18px`, `opacity:0`，`stagger .06` | 36（M） | 500，色 `#616161` | `+0.02em` | `power3.out` / 0.20 s | 至 24.23 | 同上 |

```js
const t6 = gm.timeline('#s6');
t6.from('.beat1 .num', { y:200, opacity:0, duration:0.30, ease:'expo.out' }, 20.46);
t6.from('.fog, .fog-glow', { opacity:0, duration:0.50, ease:'sine.out' }, 20.60);
t6.from('.beat1 .cap', { y:24, opacity:0, duration:0.25, ease:'expo.out' }, 20.88);
t6.to  ('.beat1 > *',  { y:-60, opacity:0, duration:0.12, ease:'power2.in' }, 21.52);
t6.from('.beat2 .num', { x:-160, opacity:0, duration:0.28, ease:'expo.out' }, 21.70);
t6.from('.beat2 .cap', { y:20,  opacity:0, duration:0.24, ease:'expo.out' }, 21.96);
t6.to  ('.beat2 > *',  { y:-60, opacity:0, duration:0.11, ease:'power2.in' }, 22.72);
t6.from('.beat3 .num', { y:200, opacity:0, duration:0.28, ease:'expo.out' }, 22.90);
t6.from('.beat3 .cap', { y:22,  opacity:0, duration:0.24, ease:'expo.out' }, 23.00);
t6.from('.keys kbd',   { y:18,  opacity:0, duration:0.20, ease:'power3.out', stagger:0.06 }, 23.10);
t6.to  ('.beat3 > *',  { y:-60, opacity:0, duration:0.11, ease:'power2.in' }, 24.23);
```
- **三层**：主 = 三个默认值连击；次 = `.fog` 这一对（`right:120px; bottom:96px`、640×360：底下一块纯 `#f62b5a` 径向块，上面盖 `rgba(36,36,36,.60)` 的矩形）——红块被压到 40% 亮度，**60% 是看得见的，不是形容词**；再加键帽的 60 ms 阶梯；环境 = 辉光缓漂。
- **可读停顿**：0.74 / 0.74 / 1.05 s。
- 关键词只用红色一次：`0.5` 那拍。前两拍的强调靠字号与等宽字体本身。

---

### 场景 7 — 回滚与输入法（24.60–30.00）

```html
<section id="s7" class="scene" data-transition="wipe-left 0.26">
  <p class="n num" data-fit="1728" data-size="460">1,000</p>
  <p class="cap">lines of scrollback</p>
  <p class="keys mono">Shift + PageUp / PageDown</p>
  <p class="n num" data-size="460">XIM</p>
  <p class="cap mono">fcitx5 · ibus</p>
  <p class="keys mono">XMODIFIERS, only if unset</p>
  <p class="hero3" data-size="152">candidates follow</p>
  <p class="hero3b" data-size="152">the caret.</p>
  <div class="caret"></div>
  <div class="cand mono"><span>fa</span><span>fat</span><span>fate</span></div>
</section>
```

| 词 | t_in | 起始偏移 | 字号 | 字重 | 字距 | easing / 时长 | 停留 | 退场 |
|---|---|---|---|---|---|---|---|---|
| `1,000` | 24.92 | `y:-200px`, `opacity:0` | 460（M） | 700 | `-0.02em` | `expo.out` / 0.30 s | 1.11 s（25.22–26.33） | `power2.in 0.11 s`（26.33–26.44） |
| `lines of scrollback` | 25.34 | `y:+24px`, `opacity:0` | 44（L3） | 500 | `+0.01em` | `expo.out` / 0.24 s | 至 26.33 | 同上 |
| `Shift + PageUp / PageDown` | 25.44 | `y:+18px`, `opacity:0`, `stagger .06` | 36（M） | 500，色 `#616161` | `+0.02em` | `power3.out` / 0.20 s | 至 26.33 | 同上 |
| `XIM` | 26.56 | `x:+180px`, `opacity:0` | 460（M） | 700 | `-0.02em` | `expo.out` / 0.28 s | 0.87 s（26.84–27.71） | `power2.in 0.11 s`（27.71–27.82） |
| `fcitx5 · ibus` | 26.96 | `y:+20px`, `opacity:0` | 44（M） | 500 | `+0.02em` | `expo.out` / 0.24 s | 至 27.71 | 同上 |
| `XMODIFIERS, only if unset` | 27.06 | `y:+18px`, `opacity:0` | 36（M） | 500，色 `#616161` | `+0.02em` | `expo.out` / 0.22 s | 至 27.71 | 同上 |
| `candidates follow` | 27.96 | `y:+140px`, `opacity:0` | 152 | 600 | `-0.02em` | `expo.out` / 0.32 s | 1.14 s（28.28–29.42） | `y:-50px, opacity:0`，`power2.in 0.12 s`（29.42–29.54） |
| `the caret.` | 28.04 | `y:+140px`, `opacity:0` | 152 | 600 | `-0.02em` | `expo.out` / 0.32 s | 同上 | 同上 |
| `.cand` 候选框 | 28.60 | `opacity:0`, `scale:.96` | 36（M） | 500 | `+0.02em` | `expo.out` / 0.20 s，随后 2 次跟随 | 至 29.42 | 同上 |

```js
const t7 = gm.timeline('#s7');
t7.from('.b1 .num',  { y:-200, opacity:0, duration:0.30, ease:'expo.out' }, 24.92);
t7.from('.b1 .cap',  { y:24,  opacity:0, duration:0.24, ease:'expo.out' }, 25.34);
t7.from('.b1 .keys', { y:18,  opacity:0, duration:0.20, ease:'power3.out', stagger:0.06 }, 25.44);
t7.to  ('.b1 > *',   { y:-60, opacity:0, duration:0.11, ease:'power2.in' }, 26.33);
t7.from('.b2 .num',  { x:180, opacity:0, duration:0.28, ease:'expo.out' }, 26.56);
t7.from('.b2 .cap',  { y:20,  opacity:0, duration:0.24, ease:'expo.out' }, 26.96);
t7.from('.b2 .keys', { y:18,  opacity:0, duration:0.22, ease:'expo.out' }, 27.06);
t7.to  ('.b2 > *',   { y:-60, opacity:0, duration:0.11, ease:'power2.in' }, 27.71);
t7.from('.hero3',    { y:140, opacity:0, duration:0.32, ease:'expo.out' }, 27.96);
t7.from('.hero3b',   { y:140, opacity:0, duration:0.32, ease:'expo.out' }, 28.04);
t7.from('.cand',     { opacity:0, scale:0.96, duration:0.20, ease:'expo.out' }, 28.60);
// 光标三次跳跃 + 候选框 0.05 s 后跟随（产品事实：每次光标移动都上报位置）
t7.to  ('.caret',  { x:0,   y:0, duration:0.02, ease:'none' }, 28.60);
t7.to  ('.cand',   { x: 132, duration:0.16, ease:'expo.out' }, 28.72);
t7.to  ('.caret',  { x: 132, duration:0.02, ease:'none' },     28.70);
t7.to  ('.cand',   { x: 264, duration:0.16, ease:'expo.out' }, 29.06);
t7.to  ('.caret',  { x: 264, duration:0.02, ease:'none' },     29.04);
t7.to  ('.hero3, .hero3b, .cand, .caret', { y:-50, opacity:0, duration:0.12, ease:'power2.in' }, 29.42);
```
- **三层**：主 = 三拍换数据；次 = 光标硬切跳跃（0.02 s，正是"立即到位"）与候选框 20 ms 后的跟随；环境 = 辉光缓漂。
- **可读停顿**：1.11 / 0.87 / 1.14 s。
- 候选条 `fa` `fat` `fate` 是伪造 IME 的候选词，全英文，不出现中文（合规"屏上文字全英文"）。

---

### 场景 8 — 定格（30.00–37.00）

```html
<section id="s8" class="scene" data-transition="whip-left 0.26 power2.inOut">
  <div class="lockup">
    <h1 class="logo" data-fit="900" data-size="300">fat</h1>
    <svg class="u u-s8" viewBox="0 0 600 40" preserveAspectRatio="none">
      <path class="u-path" pathLength="1" d="M4 28 C120 12,260 34,380 20 S540 30,596 16"
            stroke="var(--accent)" stroke-width="8" fill="none" stroke-linecap="round"/>
    </svg>
    <p class="pos">small window.</p>
    <p class="pos">inline images.</p>
    <p class="pos">no frames at rest.</p>
  </div>
  <p class="repo mono" data-type>github.com/liyutongzuishuai/fat</p>
  <p class="lic mono">MIT/X</p>
</section>
```

| 词 | t_in | 起始偏移 | 字号 | 字重 | 字距 | easing / 时长 | 停留 | 退场 |
|---|---|---|---|---|---|---|---|---|
| `fat` | 30.00 | `x:-260px`, `opacity:0` | 300 | 700 | `-0.045em` | `expo.out` / 0.34 s | 至 37.00 | 无（定格） |
| 红线（重绘） | 30.62 | `stroke-dashoffset:1` | 500×34 | — | — | `power2.out` / 0.34 s | 至 37.00 | 无 |
| `small window.` | 30.82 | `y:+26px`, `opacity:0` | 56（L3） | 600 | `+0.01em` | `expo.out` / 0.30 s | 至 37.00 | 无 |
| `inline images.` | 30.90 | 同上 | 56 | 600 | `+0.01em` | `expo.out` / 0.30 s | 至 37.00 | 无 |
| `no frames at rest.` | 30.98 | 同上 | 56 | 600 | `+0.01em` | `expo.out` / 0.30 s | 至 37.00 | 无 |
| `github.com/liyutongzuishuai/fat` | 31.70 | `data-type`，`opacity:0` | 36（M） | 500，色 `accent` | `+0.02em` | `linear` / 0.30 s | 至 37.00 | 无 |
| `MIT/X` | 32.10 | `x:+20px`, `opacity:0` | 36（M） | 500，色 `#616161` | `+0.02em` | `expo.out` / 0.24 s | 至 37.00 | 无 |

```js
const t8 = gm.timeline('#s8');
t8.from('.logo',   { x:-260, opacity:0, duration:0.34, ease:'expo.out' }, 30.00);
t8.to  ('.u-s8 .u-path', { draw:1, duration:0.34, ease:'power2.out' },   30.62);
t8.from('.pos',    { y:26, opacity:0, duration:0.30, ease:'expo.out', stagger:0.08 }, 30.82);
t8.from('.repo',   { opacity:0, duration:0.10, ease:'none' },            31.70);
t8.from('.lic',    { x:20, opacity:0, duration:0.24, ease:'expo.out' },  32.10);
// 定格后的唯一运动：全组极慢推镜 + 辉光呼吸
t8.to  ('.lockup', { scale:1.006, duration:4.60, ease:'sine.inOut' },    32.40);
t8.to  ('.amb-glow', { opacity:0.16, duration:3.00, ease:'sine.inOut' }, 33.20);
```
- **三层**：主 = `fat` 落位；次 = 红色手绘线原样重绘（与 S1 同一条 path，负责"从东西里生出来"的呼应）+ URL 打字机 + `MIT/X` 迟到 0.40 s；环境 = `.lockup` 的 4.6 s 0.006 推镜 + 辉光 0.10→0.16 呼吸。
- **可读停顿**：32.40–37.00（4.60 s 定格），最后 1.20 s 全画面零变化——社交平台自动播放时，观众能在任何一帧截图，且循环回第 0 帧不突兀。
- 版式：`fat` 左对齐于 x=192、基线 y=430；红线 y=470；三行定位语 x=192、y=620/690/760；URL x=192、y=940；`MIT/X` 右对齐 x=1728、y=940。

---

## 3 关键静帧（style frames）

**静帧 A — 7.42 s：「700×500 里的一粒 fat」**
焦点：画面正中央一块 700×500、60% 不透明、1 px 红框的窗口，里面左上角一个 26.67 px 的 `fat`，左右各 610 px、上下各 290 px 的纯 `#242424`。层级：窗框（红细线）→ 窗内小字 → 空。空即是层级。作为海报成立的理由：正方形留白 + 一根红细线 + 一个几乎看不见的词，"小"这个抽象概念被拍成了可测量的像素。这一格也是全片唯一的"负空间主角"时刻。

**静帧 B — 19.24 s：「no animation frames / at rest.」+ 一条正在熄灭的拖尾**
焦点：两行 152 px、左对齐、行距 0.92 的紧排句子占据中上部；下方 18 格标尺上，第 12 格是纯白方块，左侧 11 格正以 0.22 s 的时间常数褪成 15% 与 0.55 倍高——一条正在消失的尾迹。层级：句子（100%）→ 白光标（100%，但只有 64×56 px）→ 拖尾（≤70%）。作为海报成立的理由：静与动在同一帧里被并置，且下方那条尾巴是可测量的（18 格、220 ms、0.70），不是装饰。

**静帧 C — 32.40 s：logo 定格**
焦点：`fat` 300 px 左侧 + 一条红色手绘线 + 三行 56 px 定位语，右下角 `MIT/X`。层级：`fat` → 红色 URL → 三行定位语 → `MIT/X`。作为海报成立的理由：全部靠左对齐、单栏、四级字号递减（300 → 56 → 36），右半幅完全留空给人放标题，是标准的 key art 版式。

---

## 4 实现风险与降级

1. **1000 px 的字横向出画。**
   `fat` 在 Space Grotesk 700 / `-0.045em` 下预算宽 1560 px（余 180/180），但字体度量因浏览器而异。→ 构建时 `fitText()` 实测回写 `font-size`；若实测 > 1728，按比例缩到 1720 并同步把红线 SVG 的 `width` 改成实测宽。**降级**：字号上限降到 900 px，改由 `.scene` 的 `padding: 0 96px` 兜底。

2. **`scale(0.02667)` 把 1000 px 的字采样成模糊的 26.67 px。**
   浏览器以合成层光栅化，缩到 2.7% 会糊。→ 双元素方案：大字缩到 7.42 s 后 `opacity:0`，同时 `.w-fat-sm`（真 26.67 px 元素）`opacity:1`，中间只用 2 帧交叉（0.067 s），肉眼只看到一次"咔哒"落定，且落定后是**矢量清晰**的 26.67 px。**降级**：若仍有鬼影，把交叉改成 `clip-path` 硬切。

3. **拖尾的 220 ms 与 30 fps 网格对不齐（220 ms = 6.6 帧）。**
   逐帧写会得到 7 帧（233 ms）或 6 帧（200 ms），都不对。→ 一条 0.22 s 的 `power2.out` 同时作用在 11 个格子上（**不加 stagger**），阶梯只体现在起始不透明度；合成后的时长严格是 220 ms，不受帧率量化。**降级**：改成 3 段恒等（0.08/0.08/0.06 s）+ `opacity 0.70/0.40/0.15`，观感等价。

4. **（附加）`data-morph="win"` 跨 S3→S4 的 700×500 → 1728×936。**
   两场的窗元素必须同名同 `transform-origin`，且 S4 的窗不能有 `position` 变化。→ 两处都写死 `left/top/width/height`，morph 只吃 `width/height/x/y`。**降级**：S4 改用 `zoom-through 0.55` 纯切场，窗在 S4 内部从 `scale 0.40` 起播。

5. **（附加）S8 的 `fat` 不要依赖跨 5 个场景的 morph**——引擎只在相邻场配对。S8 的 `fat` 独立飞入，它的"血缘"由那条同一个 SVG path 承担。

---

## 5 自评

| 维度 | 自评 | 依据 |
|---|---|---|
| 开场钩子 25 | **21** | 第 0 帧即有一个撑满 81% 画幅的字正在砸落，无空白帧；0.55 s 红线落下，1.15 s 出现唯一注脚。扣分：钩子只有"大"，没有立刻给出一个反常识信息。 |
| 信息准确与密度 20 | **18** | 全片 11 条硬事实全部逐字对齐 `config.def.h` / `README.md`（700×500 / 20 pt / 0.5 pt / 60% / 1,000 / 220 ms / 18 / 0.70 / 32 MiB / ~7k 行 / XIM）。扣分：为了速度，`Shift + PageUp / PageDown` 这类操作细节只给了 0.86 s。 |
| 运动设计与可实施性 25 | **22** | 每个词的时间/偏移/字号/字重/字距/easing/停留/退场全部写死；进场与出场时长比 1 : 0.32–0.39（短 61–68%）；所有 hold ≥ 0.48 s（唯一破例是记忆点前 0.22 s 的"故意不给看"）。扣分：`data-cuts` 与 `draw` 的具体方言依赖引擎版本，需实现方核对。 |
| 视觉层级与排版 15 | **12** | 8 场全部遵守"一帧一主角"（L1 与 L2 的大小比 1000 : 200 = 5×）。扣分：全片只有字，没有任何"产品长什么样"的实物证据，纯字派对排版精度零容错——一处字距失误就全片塌。 |
| 结尾记忆点 10 | **8** | 三行定位语全是真的（small window / inline images / no frames at rest），URL 打字机 + 最后 1.2 s 真静止，可截图、可循环。扣分：与 §记忆点的"缩"相比，结尾的构图偏保守。 |
| 产品气质契合 5 | **4** | 只用 `#242424` + 一个红字，等宽字体当骨架，suckless 的克制感对得上。扣分：全片最"响"的一格（1000 px）其实最不像 `st` 家族那种安静。 |
| **合计** | **85 / 100** | |

**最弱的一环：视觉层级与排版（12/15）。** 原因不是没做，而是这类片子把全部风险压在一件事上——**字体度量**。只要实现方拿到的不是 Space Grotesk 700 的真实 advance width，`fat` 的 1560 px、`no GUI toolkit.` 的 1484 px、`32 MiB` 的 1656 px 就都会漂移，安全边距从"稳"变成"碰运气"。这也是我在 §0.4 里坚持用**构建时实测回写 `font-size`** 而不是写死 px 的唯一理由：本片的排版正确性必须由代码保证，不能由估算保证。
