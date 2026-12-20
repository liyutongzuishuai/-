# 作品 04 · 候选窗跟着光标走 —— 字打在别处，也是打不出来

- **时长 36.000 s**（1080 帧 @30 fps）/ 1920×1080 / 30 fps / **5 场**
- **logline**：打不出字是问题，字打在别处也是问题。
- **色板 tokens**（全部取自产品色板）：
  底 `#242424`（舞台 + 终端 60% 不透明叠加）· 前景 `#e6e6e6` · 白 `#ffffff` · 灰 `#616161` · 红 `#f62b5a`（**只用于前 8.4 s 的故障态**）· 绿 `#47b413`（只用于一处退出码 `0`）· **accent 青绿 `#13c299`**
  → **accent 只表示一件事：该在这里的东西，正好在这里。**（光标、tether、对齐横线、提交时的落字闪）除此之外全片不出现青绿。
  未使用：`#24acd4` `#5dc5f8` `#e3c401` `#f2affd`。
- **字体与字号阶梯**（3 级 + 1 个等宽家族）：
  - **L1 = 128 px** Inter 700（仅收尾卡主句）
  - **L2 = 96 px** Inter 700（每场标题；第 2 场的机制标题用等宽同尺寸）
  - **L3 = 40 px** Inter 400（副标 / 说明）
  - **M = JetBrains Mono**，一个等宽家族、三个光学档：**38 px**（终端网格正文 / 命令行 / 注脚）、**68 px**（第 2 场机制标题）、**96 px**（Δ 读数，与 L2 同级只是换了字面）。中文字形走 Inter（无衬线回退），网格内 38 px，候选窗内 36 px（窗内 UI 与 L3 同族缩一档）。
  - 全片最小字号 36 px，无小于 36 px 的文字。

---

## 0 设计方向

**look** —— 一台 frameless 终端（产品默认无标题栏），浮在一块几乎全黑的底上。底不是纯黑：两块极暗的光斑（青绿 9% / 蓝 7%）在墙纸上缓慢漂移，为的是让终端那层 **60% 不透明** 真的看得见——你能透过文字区看见背后那点光在动。除此之外没有任何装饰：无网格、无粒子、无玻璃拟态。这是 X11 老派的东西，不是 SaaS 发布会。

**字系统** —— 两种字，两种职责，从不混用。Inter 说话（标语、副标），JetBrains Mono 干活（终端、命令、命令的答案）。**中文字形是画面主角之一**：它出现在终端网格里、出现在候选窗里、出现在收尾卡上，而且永远是被"打"出来的，不是被排版上去的。每行字只有一个关键词，用颜色（红/白）+ 竖排对齐的横线做对比，从不用三种手法同时强调。

**运动语言** —— 全片只有一个动词：**跟着**。所以运动设计也只比较一件事：跟随的质量。
- "卡住"的所有运动都是**迟滞的**：意图出现后先僵住 8 帧（0.267 s），然后只走完应有位移的 2.5%，再在 4 帧内放弃、弹回原地，并在位置上留 ±2 px 的持续抖动。easing 全用 `power2.in`（越走越急然后断掉）。
- "通了"的所有运动都是**服帖的**：意图出现后 1 帧（0.033 s）起步，走完 100%，`expo.out` 收尾无过冲、无回弹、无抖动，落点永远对齐整数格。
- 两者延迟比 **8 : 1**，位移完成度 **2.5% : 100%**，收尾时间 **0.133 s : 0.167 s**（出口反而更长，因为它真的要走完那段路）。
- 进出规则照简报：进场 `expo.out` / `back.out(1.6)`，出场 `power2.in` 且比进场短 60–70%。

**声音策略（无音轨、静音可懂）** —— 没有音轨，所以节拍必须由**重量**打出来。第 1 场的心跳是候选窗三次徒劳的"抽一下、死三下"：4.800 / 5.600 / 6.400 三次，间隔 0.800 s，每次先把 0.267 s 的空白留给观众（读作迟疑），再用 0.200 s 抽出去、0.133 s 弹回来（读作放弃）。第 3 场的心跳正好反过来：0.700 s 一次词级落字，落完不弹（读作呼吸）。付情绪的地方靠**数字**（`Δ 1,174 px` → `Δ 58 px`），不靠任何一句需要听的解说。所有信息都在屏上，关掉画面只听声音的人本来就什么都听不到——所以每个镜头都必须自己说完一句话。

**负面占比** —— 红与迟滞只存在于 0.000–8.400 s，占全片 23.3%（前 1/3 内）。8.400 s 之后红色永久退场，一次都不回来——**唯一的例外是那枚光标本身**：它要一直红到 11.133 s，等第 2 场那根青绿竖线真的落到它头上，才褪成青绿。也就是说，红色退场的准确时刻是 11.133 s（31.0%），仍在前 1/3 之内。

### 0.1 事实核对表（逐条对应仓库原文，屏上不改一个字）
| 屏上写的东西 | 出处 |
| --- | --- |
| Wayland 会话常常导出 `GTK_IM_MODULE`/`QT_IM_MODULE`，但没有 X11 客户端需要的 `XMODIFIERS` | `docs/faq.md` "Why does my input method not work?"；`x.c:1254` 注释 |
| fat 自己找已注册的 XIM 服务，在会话没设时补 `XMODIFIERS=@im=fcitx` 或 `@im=ibus` | `README.md` "Input methods"；`x.c:1261–1280`（查 `@server=fcitx` / `@server=ibus` 两个 selection owner） |
| 会话已有的值**不覆盖** | `README.md`；`CHANGELOG.md` 0.2.1 第三条；`x.c:1267–1272`（含 `@im=` 即 return） |
| 向输入法索要 `XNFilterEvents` | `CHANGELOG.md` 0.2.1 第四条；`x.c:1284–1295` |
| **每次光标移动**都上报光标位置，候选窗跟着文字光标走，而不是停在开窗时的位置 | `CHANGELOG.md` 0.2.1 第五条；`st.c:3209` → `x.c:2117 xximspot()`，写 `XNSpotLocation` 进 `XNPreeditAttributes` |
| `fcitx5-remote --check -x` 返回 0 = 有 X11 能力的 fcitx5 在跑 | `docs/faq.md` 代码注释；`README.md` "If composition still does not work…" |
| 候选窗由输入法自己画，跟随它自己的主题 | `README.md` "The candidate window is drawn by the input method, so it follows its own theme" |
| 协议是 XIM（不是 Wayland text-input、不是 GTK IM module） | `README.md` "fat talks to a running input method over XIM" |
| `fat` 0.2.1 | `CHANGELOG.md` 顶部 |
| frameless / 60% 不透明 / 深色 Starlight 底 `#242424` | `README.md` "Foot-inspired defaults"；`docs/faq.md` 第一条 |

---

## 1 分镜表

| # | 起止(s) | 画面（谁在屏上、什么层级） | 屏上文字（逐字） | 运动（元素 → 属性 → 时长 → easing） | 出场转场 |
|---|---|---|---|---|---|
| **1a** 打不出 | 0.000–3.600 | 主角＝终端里的**红光标**与它右边那 6 个拉丁字母。次要素：光标下方两个**空心中文**（只有 1 px 灰描边、无填充）＋一个**空的三格虚线槽**。第三层：墙纸光斑漂移。舞台顶部一条 96 px 标题，窗口内左下角一行 38 px 灰注脚。 | 标题 `nothing arrives.`（`nothing` = `#f62b5a`）· 副标 `often the session never set XMODIFIERS.`（`never` = `#f62b5a`）· 窗内注脚（等宽 38）：`GTK_IM_MODULE=fcitx  QT_IM_MODULE=fcitx` / 下一行 `XMODIFIERS=`（值位空白，下面一道 120 px 红色 1 px 线脉动两次） | 0.000 第 0 帧即已成立：`ni hao` 已打完、红光标常亮 → 0.033 标题 `y:18→0, opacity:0→1`（0.500 `expo.out`）→ 0.533 `ni hao` 下 1 px 红线 `stroke-dashoffset:1→0`（0.400 `power3.inOut`）→ 0.667 空心 `你好` 两字 `opacity:0→1, y:+2→0`，stagger 0.100（0.500 `power2.out`）→ 1.200 虚线槽 `scale:.94→1, opacity:0→1`（0.267 `back.out(1.6)`）→ 1.900/1.983/2.067 槽内三条占位横线依次**硬切**消失（每条 0.067，`linear`，无淡出）→ 2.200 注脚 `opacity:0→1`（0.300 `power3.out`）→ 2.600 红下划线脉动 ×2（`opacity:.35→1→.35`，各 0.167）→ 3.267 空心字与虚线槽 `power2.in` 0.167 退场，错的先走 | 场内硬换（同一扇窗、内容整体上滚 0.267 `power2.in`，读作"清屏/另一天"） |
| **1b** 候选项留在原地 | 3.600–8.400 | 主角变成**两只手的距离**：左边是屏内光标，右边是 1,174 px 外、**悬在舞台右下角的那块候选窗**（208×160 px，青绿描边被换成灰描边、整体压暗到 70%）。一条 2 px **红 tether** 把两者连起来，长度不再变化。舞台左下角出现 96 px 的 Δ 读数。 | 标题 `candidate window, left behind.`（`behind` = `#f62b5a`）· 副标 `it stays where the window opened.` · 读数 `Δ 1,174 px` | 3.600–3.933 候选窗从画幅右缘外 `x:+420→0` 飞入（0.433 `expo.out`，带 0.94→1 缩放）→ 4.267 标题换字：旧 `y:0→-12, opacity→0`（0.133 `power2.in`），新 `y:16→0, opacity:0→1`（0.333 `expo.out`）→ 4.400 红 tether `stroke-dashoffset:1→0`（0.400 `power2.in`）→ 4.800/5.600/6.400 候选窗**三次徒劳**：延迟 0.267 后才 `translate(-26,+14)` 走完 0.200（`power2.in`），停 0.100，再 `translate(0,0)` 0.133 弹回（`power2.in`）；每次伴随位置 ±2 px `sine.inOut` 抖动，永不停 → 6.400 读数 `textContent` 0→1,174（0.900，`power2.out` 收口，数字跳动到 1,174 后**冻住**）→ 7.733 候选窗最后一次 3 px 抽动后彻底不动 | `morph 0.367 expo.out`：同一块候选窗（`data-morph="panel"`）从右下角飞成第 2 场的机制带；同一枚光标（`data-morph="caret"`）原位留在窗内左下，**还是红的**——它要等到 11.133 s 那根竖线落到头上才翻色；Δ 读数（`data-morph="delta"`）原位留在左下、压暗到 40%（它这一场量不到任何东西） |
| **2** 补上那一行 | 8.400–13.200 | 主角＝一行 68 px 等宽机制标题 `XMODIFIERS=@im=fcitx`，它从刚才那块"错的"候选窗里长出来。次要素：它脚下一道 2 px 青绿对齐横线（长出后横向延展到与文字等宽），以及左右两枚 38 px 等宽事实标签。窗内底部一条 1 px 分隔线 + 一行灰注脚。光标孤零零立在窗内左下，等着被接到。 | 标题 `fat sets it itself.` · 机制行 `XMODIFIERS=@im=fcitx` · 标签 `@server=fcitx` / `XNFilterEvents` · 注脚 `an XMODIFIERS you set is used unchanged.` | 8.400–8.567 候选窗整体 `scaleY:1→.014`（0.167 `power2.in`）塌成一条 2 px 线 → 8.567 机制行 `clip-path:inset(100% 0 0 0)→inset(0)`（0.433 `expo.out`），文字自下而上"从线里升起来" → 8.600 对齐横线 `scaleX:0→1`（0.400 `expo.out`，与文字等宽后停在文字两端）→ 8.933 / 9.100 两枚标签 `y:10→0, opacity:0→1`，stagger 0.167（各 0.300 `power3.out`）→ 10.800 一根 2 px 青绿竖线从横线中点 `stroke-dashoffset:1→0` 落到光标顶（0.500 `expo.out`）→ 11.133 光标 `#f62b5a→#13c299` 交叉淡入 0.133，同时 1 px 光环 `scale:1→2.4, opacity:.45→0`（0.500 `power2.out`）→ 11.300 窗内 1 px 分隔线 `scaleX:0→1`（0.400 `expo.out`）→ 11.500 注脚 `opacity:0→1, y:8→0`（0.300 `power3.out`）→ 12.400 起静止可读 | `cover-left 0.333 power2.in`；那根青绿竖线与光标一起被左侧推走，**变成第 3 场的 preedit 下划线**（`data-morph="wire"`） |
| **3** 跟着走（含 7 秒记忆点） | 13.200–26.000 | 主角＝**光标 + 候选窗 + 它们之间那根恒长 58 px 的 tether**，三者作为一个整体移动，是全片唯一一次"一个东西"的镜头。次要素：正在被消费的拼音（灰、等宽 38）、落进网格的中文字形（白）、96 px 的 Δ 读数。第三层：墙纸光斑、镜头 1.000→1.060 缓推。 | 标题 `it follows.`（`follows` = `#ffffff` + 2 px 青绿下划线）· 读数 `Δ 58 px` · 候选窗逐字内容见 §2.4 表 | 13.200–13.533 拼音 `ni hao` 6 格逐个 `opacity:0→1, y:+3→0`，间隔 0.100（各 0.100 `power2.out`）；光标每格 `x:+22.8` 步进 0.133 `expo.out`，**格与格之间零停顿** → 14.267 候选窗 `scale:.94→1, y:+10→0, opacity:0→1`（0.267 `expo.out`，`transform-origin` 打在锚点左上）；**同一帧**读数 `data-scramble` 由 `1,174` 滚成 `58`（0.200），数字由灰转青绿（0.133），下方 2 px 青绿下划线 `scaleX:0→1`（0.300 `expo.out`）——数字塌下去的那一刻，就是这条线短下来的那一刻 → 15.000 提交 `你好，`：候选首行闪 `#13c299→#ffffff→#13c299`（0.067×2），三字形落 `scale:1.10→1` stagger 0.033（各 0.167 `expo.out`），preedit 下划线 `scaleX:1→0`（0.133 `power2.in`），光标 +91.2（0.167 `expo.out`），候选窗 +91.2 且 **晚 0.033 起步**（0.167 `expo.out`）→ 16.300–17.400 连打 `zhong wen shu ru gen zhe guang biao`（35 格，0.028/格，`linear`，下划线同步长到 798 px，一次 `power2.out` 0.400 收口）→ **19.000–26.000 见 §2.4** → 25.600 整体再推 0.004 后停住 | `push-up 0.300 power2.in`（整扇窗向上推走，读数与 tether 一起被带走） |
| **4** 窗是他们的 | 26.000–29.800 | 主角＝终端里那行**命令与它的答案 `0`**（答案用绿 `#47b413`，全片唯一一次绿）。次要素：标题与副标在窗外顶部。窗内其余全空——这是全片最静的一场。 | 标题 `the window is theirs.`（`theirs` = `#ffffff`）· 副标 `candidate styling comes from your input method.` · 命令行 `$ fcitx5-remote --check -x; echo $?` · 输出 `0` | 26.000–26.400 窗口 `y:+40→0, opacity:0→1`（0.400 `expo.out`）→ 26.400 命令 `data-type` 逐字（0.016/字，33 字 = 0.528，`linear`）→ 26.900 `0` `scale:1.6→1, opacity:0→1`（0.200 `back.out(1.6)`）+ 1 px 绿光环 `scale:1→3, opacity:.4→0`（0.433 `power2.out`）→ 27.200 标题 `y:14→0, opacity:0→1`（0.333 `expo.out`）→ 27.600 副标 `y:10→0, opacity:0→1`（0.333 `power3.out`）→ 28.200–29.800 静止可读 1.600（全片最长的一次静止，故意的：让观众喘一口） | `zoom-through 0.267 power2.in`（镜头穿过 `0` 这个字，字形放大到撑满画幅后切黑一帧；退出加速，比任何进场都短） |
| **5** 收尾卡 | 29.800–36.000 | 主角＝两行 128 px 主句；次要素＝它上面一行 40 px 的**中文回响**（第 3 场那句话被搬上来）、下面 `fat` 字标 + 一句定位 + 地址。只有一样东西在动：一道 2 px 青绿横线从 tether 变来。 | `typing was never` / `the hard part.`（`typing was never the` 用 `#616161`，`hard part.` 用 `#ffffff`）· `输入不该是终端的功能缺口` · `fat` · `a small X11 terminal` · `github.com/liyutongzuishuai/fat` | 30.100 第 3 场那句中文 `y:-120→0, scale:.62→.40, opacity→1`（0.500 `expo.out`，从窗口里飞上来变成 40 px 回响）→ 30.400 tether `rotate:0→90deg`（0.267 `power3.inOut`）再 `scaleX:1→7.29`（0.400 `expo.out`，58→423 px）变成 `hard part` 的下划线 → 30.600 / 30.700 主句两行按 `data-split="words"` 起，词间隔 0.060，每词 `y:34→0, clip-path`（0.500 `expo.out`）→ 31.500 `fat` + 定位 + 地址 `y:12→0, opacity:0→1`（0.400 `power3.out`）→ 32.600–36.000 环境：镜头 1.000→1.025（3.400 `sine.inOut`）、光斑漂移、**35.000 下划线右端一枚 2 px 青绿方块闪一下（0.500 方波）**，最后一帧仍在亮 | 停在 36.000 硬切 |

---

## 2 逐场景实现说明

### 2.0 全局几何常量（照抄，别自己算）

```
舞台        1920 × 1080，底 #242424
墙纸        两块 radial-gradient 光斑：
            A rgba(19,194,153,.09) 圆心(280,240) r=900
            B rgba(36,172,212,.07)  圆心(1700,900) r=1100
            36 s 内各漂移 10 px（sine.inOut, repeat:-1, yoyo）
终端窗      x=360 y=284 w=1200 h=600  radius 12
            bg rgba(36,36,36,.60)   border 1px rgba(230,230,230,.08)
            box-shadow 0 30px 80px rgba(0,0,0,.50)
            无标题栏（frameless 是产品默认，顶边只有那道 1 px 分隔）
文字区      x 400 → 1520（内边距左右各 40），y 328 → 844（上 44 / 下 40）
网格        等宽 JetBrains Mono 38 px / 行高 52
            cellW = 22.8   cellH = 52   rowTop(i) = 328 + 52i   （i = 0…9）
            中文 1 字 = 2 格 = 45.6 px，基线与等宽对齐后再 +1 px 光学修正
光标        宽 2 高 40，y = rowTop + 6
            红 #f62b5a（0.000–11.133）/ 青绿 #13c299（11.133 起，被竖线碰到的下一帧）
            打字时常亮，静止时 1.060 s 方波（0.530 亮 / 0.530 灭）
输入区      preedit 下划线：高 1.5 px，y = rowTop + 47，x 从光标右缘起
            青绿，无圆角（终端里的下划线就该是方的）
候选窗      w=208 h=160 radius=10
            bg #2e2e2e  border 1px rgba(19,194,153,.35)
            box-shadow 0 18px 44px rgba(0,0,0,.55)   padding 8
            3 行 × 行高 48（合计 144 + 16 = 160）
            行内：序号 cell x+8 宽 26，等宽 38 #616161
                  字形 x+40，Inter 36，letter-spacing 1px，#e6e6e6
            选中行：bg #13c299 radius 6，左右各内缩 4，字形 #242424
            锚定规则（"通了"）：left = caret.x + 8，top = rowTop + 64
            transform-origin: left top（缩放围着锚点长，不从中心炸开）
tether      SVG 直线，stroke 2px，round cap
            A = (caret.x + 1, rowTop + 6)      ← 光标左上角
            B = (panel.left, panel.top)        ← 候选窗左上角
            通了时恒为 √(7² + 58²) = 58.4 → 读数写 58
            卡住时 A=(447,334) B=(1528,792) → √(1081²+458²) = 1174.02 → 读数写 1,174
            颜色：4.400–8.400 用 #f62b5a（只有它和光标是红的）；8.400 起整条退场，
            14.267 重新画成 #13c299（0.133 交叉）
            **通了之后 tether 只 translate，绝不重算端点、绝不改长度**
Δ 读数      x=360，baseline y=1016，等宽 96 px
            `Δ` #616161；数字三态：#f62b5a（0.000–8.400，坏着）→ #616161（8.400–14.267，
            旧的账，压在 40% 不透明度）→ #13c299（14.267–26.000，量准了），
            `px` 38 px #616161；数字下方 2 px 青绿下划线，14.267 才长出
标题带      x=360，top=104，Inter 700 96 px / line-height 1.04
副标带      x=360，top=224，Inter 400 40 px / line-height 1.20，#a0a0a0
帧预算      1 帧 = 33.3 ms。所有时长取 0.033 / 0.067 / 0.100 / 0.133 / 0.167 /
            0.200 / 0.233 / 0.267 / 0.300 / 0.333 / 0.367 / 0.400 / 0.433 / 0.467 / 0.500
```

### 2.1 第 1 场（0.000–8.400）· 打不出 / 候选项留在原地

**DOM 结构建议**
```
.stage
  .wall                          （两块光斑，全片都在）
  .headline  > .w-nothing        「nothing arrives.」  ← 4.267 s 原地换字
  .subline   > .w-never
  .term                          ← data-morph="term"，全片同一个元素
    .term-inner
      .row.row-0 > .prompt 「$ 」 + .type 「ni hao」 + .caret「data-morph=caret」
      .row.row-1 > .ghost-cjk 「你好」（空心）
      .slot    > 3 × .slot-cell > .slot-bar
      .note    > .note-path + .note-empty
  .panel                         ← data-morph="panel"，此时挂在 (1528,792)
    .panel-row ×3 > .pnum + .pcjk
  .tether   (svg)
  .delta    > .delta-mark + .delta-num + .delta-unit
```

**关键 `gm.timeline` 调用**
```js
// 0.000 第 0 帧：什么都不许"准备入场"。红光标、ni hao、提示符都在。
T.set('.caret', { opacity: 1, backgroundColor: '#f62b5a' }, 0)
T.from('.headline', { y: 18, opacity: 0 }, { duration: .500, ease: 'expo.out' }, .033)
T.to('.rule-wrong', { draw: 1 }, { duration: .400, ease: 'power3.inOut' }, .533)
T.from('.ghost-cjk span', { opacity: 0, y: 2 },
       { duration: .500, ease: 'power2.out', stagger: .100 }, .667)
T.from('.slot', { scale: .94, opacity: 0 }, { duration: .267, ease: 'back.out(1.6)' }, 1.200)
// 三条占位横线是硬切消失，不是淡出：这条"没有候选"必须是硬的
T.to('.slot-bar:nth-child(1)', { opacity: 0 }, { duration: .067, ease: 'linear' }, 1.900)
T.to('.slot-bar:nth-child(2)', { opacity: 0 }, { duration: .067, ease: 'linear' }, 1.983)
T.to('.slot-bar:nth-child(3)', { opacity: 0 }, { duration: .067, ease: 'linear' }, 2.067)
// 徒劳的三次：延迟 8 帧、只走 2.5%（≈29.5 px）、4 帧内放弃
;[4800, 5600, 6400].forEach(t => {
  T.to('.panel', { x: -26, y: 14 }, { duration: .200, ease: 'power2.in', delay: .267 }, t)
   .to('.panel', { x: 0,   y: 0  }, { duration: .133, ease: 'power2.in' }, t + .567)
})
// 位置抖动永不停止，这是"不稳"的来源
T.to('.panel', { keyframes: { x: [0, 2, 0, -2, 0] } },
       { duration: 1.2, ease: 'sine.inOut', repeat: -1 }, 4.800)
T.from('.delta', { opacity: 0 }, { duration: .400, ease: 'expo.out' }, 6.400)
T.to('.delta-num', { textContent: 1174 }, { duration: .900, ease: 'power2.out' }, 6.400)
```

**三层** —— 主运动：候选窗三次徒劳的"想走又走不了"。次级细节：tether 的红线是 `power2.in` 描出来的（越描越快、然后停），候选窗永远带着 ±2 px 的抖。环境微动：光斑漂移 + 镜头静推 1.000→1.010（8.400 s 内只动 1%，几乎察觉不到，但画面不死）。

**可读停顿** —— 2.267–3.267（空槽全部熄灭后 1.000 s，只有红光标在闪）；7.733–8.400（0.667 s 的死寂）。

**每个节拍只有一个主角** —— 1a 的主角是光标（2 px 宽，但它对面那 6 个字母字号是它的 19 倍宽、两个空心字是它的 22.8 倍宽……所以主次关系靠**对比色**建立：全场唯一的高饱和红落在光标和标题里的 `nothing` 上，其余全是灰）。1b 的主角是 tether（2 px 长线，唯一的红）——候选窗 208×160 px 但被压暗到 70% 明度，Δ 读数 96 px 但只在 6.400 才出现。

### 2.2 第 2 场（8.400–13.200）· 补上那一行

**DOM 结构建议**
```
.term
  .term-inner.is-diagram
    .mech              ← 由 .panel 的 scaleY 塌成的那条线长出来的
      .mech-line       「XMODIFIERS=@im=fcitx」（68 px 等宽）
      .mech-rule       （2 px 青绿，横在文字基线下 12 px）
    .fact.fact-a       「@server=fcitx」
    .fact.fact-b       「XNFilterEvents」
    .foot-rule         （1 px #616161 分隔线）
    .foot-note         「an XMODIFIERS you set is used unchanged.」
    .caret.is-lone     ← 同一枚光标，8.400 从红走到青
  .wire                （2 px 青绿竖线，从 .mech-rule 落到光标顶）
```

**关键 `gm.timeline` 调用**
```js
// 读数跟着 morph 一起进来了，但此刻它量不到任何东西 —— 压到 40%，它在等
T.to('.delta', { opacity: .40 }, { duration: .200, ease: 'power2.out' }, 0)
T.to('.delta-num', { color: '#616161' }, { duration: .200 }, 0)   // 红退场，全片不再回来
// 错的窗塌成一条线 —— 这是全片最重要的一次"生出"
T.to('.panel', { scaleY: .014 }, { duration: .167, ease: 'power2.in' }, 0)
T.fromTo('.mech-line', { clipPath: 'inset(100% 0 0 0)' },
                         { clipPath: 'inset(0% 0 0 0)' },
         { duration: .433, ease: 'expo.out' }, .167)
T.from('.mech-rule', { scaleX: 0 }, { duration: .400, ease: 'expo.out' }, .200)
T.from('.fact-a', { y: 10, opacity: 0 }, { duration: .300, ease: 'power3.out' }, .533)
T.from('.fact-b', { y: 10, opacity: 0 }, { duration: .300, ease: 'power3.out' }, .700)
T.to('.wire', { draw: 1 }, { duration: .500, ease: 'expo.out' }, 2.400)   // 绝对 10.800
T.to('.caret', { backgroundColor: '#13c299' }, { duration: .133 }, 2.733)
T.fromTo('.halo', { scale: 1, opacity: .45 }, { scale: 2.4, opacity: 0 },
         { duration: .500, ease: 'power2.out' }, 2.733)
T.from('.foot-note', { y: 8, opacity: 0 }, { duration: .300, ease: 'power3.out' }, 3.100)
```

**三层** —— 主运动：机制行从候选窗的残骸里升起（`inset` 遮罩自下而上，0.433 s）。次级细节：对齐横线先与文字等宽再停在文字两端（这是"对齐"这个概念唯一一次被画出来），青绿竖线落地时光标换色 + 一圈光环。环境微动：镜头 1.010→1.020。**还有一处刻意的"退"**：Δ 读数整场停在 40% 不透明度——一个量不到东西的仪表不该亮着；它要等到 14.267 s 候选窗真的落到光标下面，才被叫醒、坍成 `58`。

**可读停顿** —— 9.400（两枚标签到齐）到 10.800 之间 1.200 s 的静止；11.800–13.200 的 1.400 s 收束停顿，让观众读完那句注脚（这是全片唯一的"免责声明"，值得给它时间）。

**关键词** —— 每行一个：标题里 `itself`（`#ffffff`，其余 `#e6e6e6`）；机制行里 `@im=fcitx`（青绿，因为它是"对齐"这件事的名字）；注脚里 `unchanged`（`#e6e6e6`，其余 `#616161`）。

### 2.3 第 3 场（13.200–19.000）· 建置：让拼音先落进网格

**DOM 结构建议**
```
.term
  .term-inner
    .row.row-0
      .prompt 「$ 」
      .committed > .g（每个中文字一个 span，2 格宽）
      .preedit   「ni hao」/「zhong wen …」（等宽 38，灰 #a0a0a0）
        .preedit-rule  （1.5 px 青绿下划线，随 preedit 宽度）
      .caret
  .panel  （锚在 caret 上）
  .tether
.delta
```

**关键 `gm.timeline` 调用**
```js
// preedit 逐格出现，光标逐格步进 —— 和 S1 的顿挫对照
'ni hao'.split('').forEach((ch, i) => {
  T.from(`.preedit span:nth-child(${i+1})`, { opacity: 0, y: 3 },
         { duration: .100, ease: 'power2.out' }, 0 + i * .100)
  T.to('.caret', { x: 22.8 * (i + 1) }, { duration: .133, ease: 'expo.out' }, 0 + i * .100)
})
T.from('.panel', { scale: .94, y: 10, opacity: 0 },
       { duration: .267, ease: 'expo.out' }, 1.067)          // 锚点左上为原点
// 窗口落到正确位置的同一帧，距离数字塌下去 —— 全片最重要的一次"变短"
T.to('.tether', { draw: 1 }, { duration: .133, ease: 'linear' }, 1.067)
T.to('.tether', { stroke: '#13c299' }, { duration: .133 }, 1.067)
T.to('.delta-num', { textContent: 58 }, { duration: .200, ease: 'expo.out' }, 1.067)
T.to('.delta-num', { color: '#13c299' }, { duration: .133 }, 1.067)
T.from('.delta-rule', { scaleX: 0 }, { duration: .300, ease: 'expo.out' }, 1.067)
// 提交：候选窗必须晚 1 帧起步，走完全程，不回弹
T.to('.preedit-rule', { scaleX: 0, transformOrigin: 'left center' },
     { duration: .133, ease: 'power2.in' }, 1.800)
T.from('.committed .g', { scale: 1.10, opacity: 0 },
       { duration: .167, ease: 'expo.out', stagger: .033 }, 1.800)
T.to('.caret', { x: '+91.2' }, { duration: .167, ease: 'expo.out' }, 1.800)
T.to('.panel', { x: '+91.2' }, { duration: .167, ease: 'expo.out' }, 1.833)  // ← +1 帧
```

**三层** —— 主运动：光标与候选窗的同步步进（0.167 s `expo.out`，位移 91.2 px）。次级细节：候选窗首行提交瞬间的 `#13c299→#ffffff→#13c299` 双闪（0.067 一闪），下划线从右往左吃掉的 `power2.in`。环境微动：镜头开始 1.000→1.060 的极缓推（一直持续到 26.000）。

**可读停顿** —— 14.500–15.000（候选窗出现后 0.500 s，让人读完 `你好 / 你号 / 拟好` 三行——这是全片唯一一次要求观众真读候选窗内容）。

### 2.4 7 秒记忆点（19.000–26.000）· 那根不伸缩的线

> **一句话**：`Δ 1,174 px` 那根弯长了的红线，在 **14.267 s**（候选窗第一次落到正确位置的那一帧）变成 `Δ 58 px` 一根短短的、青绿的小线；此后的 7 秒里光标走了 410.4 px、候选窗跟着走了 410.4 px、五个词落进屏幕，**那根线的长度一个像素都没变。**

这是全片唯一一次让观众**盯着一个恒量**看。它的杀伤力全在"不变"上：镜头在推、字在长、光斑在漂，只有 58 px 不动。换个产品这条线就不成立——只有每次光标移动都上报位置的终端，才画得出这条线。

**7 秒内的三次呼吸**

| 段落 | 时间 | 发生什么 | 运动质量 |
|---|---|---|---|
| ① 校准 | 19.000–19.400 | 数字已经在 14.267 s 就塌成 `58` 了（那是全片第一次"距离变短"，不许在这里重复一次）。这 0.400 s 只做一件事：标题 `it follows.` 两个词 stagger 0.060 落下（各 0.333 `expo.out`），句号最后单独落（0.267 `back.out(1.6)`），落点是两个词的右侧、距字 6 px | 进场 `expo.out`，句号 `back.out` 微弹 |
| ② 五次落字 | 19.400–22.567 | 5 次词级提交（见下表），节拍 **0.700 s**（21 帧）。每次：拼音 0.200 s 打进来 → 停 0.033 → 落字 0.167 s（双字 stagger 0.033）→ 光标滑 91.2 px 0.167 s `expo.out` → 候选窗**晚 1 帧**同距滑（0.167 `expo.out`）→ 停 0.333 等下一个词 | 全 `expo.out`，零过冲、零回弹、零抖动 |
| ③ 静与影 | 22.700–26.000 | 22.700 候选窗 `scale:.94, opacity→0`（0.200 `power2.in`）收起（没在组字了，窗就该没了——这条也是真的）；23.200 中文句子下方浮出 18% 不透明度的原始拼音残影 `ni hao zhong wen shu ru gen zhe guang biao zou`（0.500 `power2.out`）；24.600 残影 `opacity→0`（0.400 `power2.in`）；镜头 1.060→1.045（2.000 `sine.inOut`） | 收与散都 `power2.in`，比进场短 |

**五次落字的精确时刻（照抄进代码）**

| # | 提交时刻 | 提交的词 | 落字前 preedit | 候选窗三行 | 光标 x | 候选窗 left |
|---|---|---|---|---|---|---|
| 1 | 19.600 | 中文 | `zhong wen` | `1 中文` / `2 中问` / `3 重文` | 582.4 → 673.6 | 590.4 → 681.6 |
| 2 | 20.300 | 输入 | `shu ru` | `1 输入` / `2 收入` / `3 书入` | 673.6 → 764.8 | 681.6 → 772.8 |
| 3 | 21.000 | 跟着 | `gen zhe` | `1 跟着` / `2 根着` / `3 跟这` | 764.8 → 856.0 | 772.8 → 864.0 |
| 4 | 21.700 | 光标 | `guang biao` | `1 光标` / `2 光彪` / `3 广标` | 856.0 → 947.2 | 864.0 → 955.2 |
| 5 | 22.400 | 走 | `zou` | `1 走` / `2 奏` / `3 揍` | 947.2 → 992.8 | 955.2 → 1000.8 |

（每次提交的落字动作在提交时刻 +0.167 s 完成；表里的箭头就是那 0.167 s。候选窗行的换字发生在光标到位后 0.100 s，先出旧三行淡出 0.067 `linear`、新三行 0.100 `power3.out` 接上，不重排、不跳高。）

**候选窗逐字内容全表**（全片所有出现的候选，一字不改）

| 触发拼音 | 三行候选（序号 + 字形，逐字） |
|---|---|
| `ni hao` | `1 你好` · `2 你号` · `3 拟好` |
| `zhong wen` | `1 中文` · `2 中问` · `3 重文` |
| `shu ru` | `1 输入` · `2 收入` · `3 书入` |
| `gen zhe` | `1 跟着` · `2 根着` · `3 跟这` |
| `guang biao` | `1 光标` · `2 光彪` · `3 广标` |
| `zou` | `1 走` · `2 奏` · `3 揍` |

最终屏幕上的那一行（这才是全片的胜利画面，逐字）：
```
$ 你好，中文输入跟着光标走
```
（`$ ` 2 格 = 45.6 px 起排；`你好，` 6 格 136.8 px → 582.4；9 个中文字 410.4 px → 992.8。末字 `走` 落定的那一刻，光标停在 992.8，候选窗停在 1000.8，tether 58 px。）

**三层** —— 主运动：光标 + 候选窗 + tether 作为一个刚体平移（这是全片唯一"一个东西在动"的镜头）。次级细节：每次落字的 `scale:1.10→1` 与青绿下划线 0.100 s 的闪、候选窗首行的高亮从左往右吃掉序号。环境微动：镜头 1.000→1.060 缓推、光斑漂移、终端窗边框上那 1 px 的青绿微光（`rgba(19,194,153,.0→.35)`，7 秒内只加 35%）。

**可读停顿** —— 22.900–23.200（候选窗刚收，0.300 s 干净的空）；25.200–25.600（残影散尽，0.400 s 只留那根线）。

### 2.5 第 4 场（26.000–29.800）· 窗是他们的

**DOM 结构建议**
```
.term > .term-inner.is-quiet
  .row.row-0 > .prompt「$ 」 + .cmd「fcitx5-remote --check -x; echo $?」
  .row.row-1 > .exit-code「0」（绿 #47b413） + .halo
.headline > .w-theirs
.subline
```

**关键 `gm.timeline` 调用**
```js
T.from('.term', { y: 40, opacity: 0 }, { duration: .400, ease: 'expo.out' }, 0)
T.to('.cmd', { textContent: 'fcitx5-remote --check -x; echo $?' },
     { duration: .528, ease: 'linear' }, .400)          // data-type，0.016 / 字，33 字
T.fromTo('.exit-code', { scale: 1.6, opacity: 0 }, { scale: 1, opacity: 1 },
         { duration: .200, ease: 'back.out(1.6)' }, .900)
T.fromTo('.halo', { scale: 1, opacity: .40 }, { scale: 3, opacity: 0 },
         { duration: .433, ease: 'power2.out' }, .900)
T.from('.headline', { y: 14, opacity: 0 }, { duration: .333, ease: 'expo.out' }, 1.200)
T.from('.subline',  { y: 10, opacity: 0 }, { duration: .333, ease: 'power3.out' }, 1.600)
```

**三层** —— 主运动：`0` 弹出来的那一下（`back.out(1.6)`，全片唯一一次过冲，因为这是全片唯一一个"成功"的符号）。次级细节：绿色光环扩散 3 倍、命令行逐字打进来。环境微动：镜头停住（这一场镜头**不动**，是刻意的：让上一场的推镜歇下来）。

**可读停顿** —— 28.200–29.800，1.600 s 全静。这不是浪费：观众刚被 7 秒的记忆点顶到高潮，需要一次长的呼气，不然收尾卡会被情绪的余波吞掉。

### 2.6 第 5 场（29.800–36.000）· 收尾

**DOM 结构建议**
```
.endcard
  .echo-cjk        「你好，中文输入跟着光标走」（40 px，#a0a0a0，letter-spacing 2）
  .hero
    .line-1        「typing was never」（#616161）
    .line-2        「the hard part.」  （#ffffff）
  .afterglow       （2 px 青绿，从 tether 变来的下划线，落在 .line-2 下方 14 px）
    .afterglow-cap ×2   （两端各一枚 2×2 px 青绿方块）
  .mark            「fat」（96 px Inter 700 #ffffff）
  .position        「a small X11 terminal」（40 px #a0a0a0）
  .repo            「github.com/liyutongzuishuai/fat」（36 px 等宽 #616161）
```

**位置（照抄）**
```
.echo-cjk   x=240  top=250                      40 px / 行高 52
.line-1     x=240  top=330                      128 px / 行高 134，「typing was never」止于 x≈1366
.line-2     x=240  top=464                      128 px，「the hard part.」止于 x≈1220
.afterglow  x=520  y=580  宽 58 → 423 px，高 2 px  （x=520 正好是「hard」起笔处）
.mark       x=240  top=700                      96 px
.position   x=380  top=736                      40 px（与 fat 同基线并排）
.repo       x=240  top=800                      36 px 等宽，#616161，字宽 691 px
```
（下划线的 423 px 是算出来的，不是画出来的：tether 长 58 px → 转 90° 成 58 px 横线 → `scaleX: 7.29` → 58 × 7.29 = 422.8 px，正好压住 `hard part` 两个词。）

**关键 `gm.timeline` 调用**
```js
T.fromTo('.echo-cjk', { y: -120, scale: .62, opacity: 0 },
                      { y: 0, scale: .40, opacity: 1 },
         { duration: .500, ease: 'expo.out' }, .300)
T.to('.afterglow', { rotate: 90 }, { duration: .267, ease: 'power3.inOut' }, .600)
T.to('.afterglow', { scaleX: 7.29 }, { duration: .400, ease: 'expo.out' }, .867)  // 58 → 423
T.from('.hero .line-1 [data-w]', { y: 34, opacity: 0, clipPath: 'inset(0 0 100% 0)' },
       { duration: .500, ease: 'expo.out', stagger: .060 }, .800)
T.from('.hero .line-2 [data-w]', { y: 34, opacity: 0, clipPath: 'inset(0 0 100% 0)' },
       { duration: .500, ease: 'expo.out', stagger: .060 }, .900)
T.from('.mark, .position, .repo', { y: 12, opacity: 0 },
       { duration: .400, ease: 'power3.out', stagger: .080 }, 1.700)
// 最后一秒还活着：下划线右端的方块闪一下，正好在 36.000 那一帧亮着
T.to('.afterglow-cap', { opacity: [0, 1, 0] }, { duration: .600, ease: 'steps(1)' }, 5.200)  // 35.000–35.600 亮着
```

**三层** —— 主运动：那句话两行的词级掀开（每词 0.500 s `expo.out`，词间隔 0.060）。次级细节：tether 转 90° 再拉长 7.29 倍变成下划线（58 → 423 px，正好是「hard part」两个词的宽度）（**这是全片最后一条"东西从东西里生出来"**：那根量距离的线，最后变成了给一句话画的下划线）；结尾方块方波闪。环境微动：镜头 1.000→1.025（3.400 `sine.inOut`）+ 光斑漂移，持续到最后一帧。

**可读停顿** —— 32.500–36.000，3.500 s。长，但这是结束卡，且环境一直在动，画面不死。

---

## 3 关键静帧（style frames）

### 静帧 A · 0.000 s（第 0 帧，也是海报一）
屏幕是一整块 `#242424`，左上三分之一处一行巨大灰字 `nothing arrives.`，其中 `nothing` 是红。其下是一扇 1200×600 的暗窗，窗内只有五个元素：一个绿的 `$`、六个等宽的 `ni hao`、一枚 2 px 宽的红光标、两个只有描边的空心汉字、一个空着的虚线三格槽。
**为什么成立**：整张图只有**一个红**（光标）和**一个字级的红**（nothing），观众第一眼先看到标语的洞，然后被那枚细红光标钉住——一个 2 px 宽的东西撑住 1920 px 的画面，靠的是它周围全是空。空心字是这张图的关键：它说的是"你本来要打的字"，不是"我们做不出的字"。

### 静帧 B · 15.100 s（候选窗贴住光标）
中文「你好，」正在落进网格（第一个字的 `scale` 已收到 1.02，全角逗号刚开始走），`ni hao` 的下划线正在从左往右缩成零，候选窗左上角落在光标右 8 px、该行行顶下 64 px（净距 58 px），三行 `1 你好 / 2 你号 / 3 拟好` 里首行是整块青绿。58 px 的青绿 tether 把光标上角和窗口左上角连起来。
**为什么成立**：这是全片唯一一张"两个东西的**距离**本身就是内容"的图。焦点明确（青绿块是画幅里唯一的实色块，面积约占 0.8%，但它被三行白字和一条线框住），留白凶狠（窗口右侧 530 px 全空），层级清楚（字形 36 px < 候选窗 208 px 宽 < 窗口 1200 px 宽）。

### 静帧 C · 23.600 s（7 秒记忆点的静止面）
一行 12 个字符停在窗口第一行（`你好，` + 9 个中文字，共 11 个汉字 + 1 个全角逗号），末尾光标青绿，候选窗已经收起，只剩那根 58 px 的线还连着光标和它上方那个已经空出来的位置——线短得几乎像一个标点。左下角 `Δ 58 px` 96 px 大字。
**为什么成立**：整张图几乎全是灰和黑，唯一的颜色是那 58 px 和读数。它像是给"距离"这件事拍的一张证件照。作为海报，它的标题可以是任意一句"输入应该发生在你写字的地方"。

---

## 4 实现风险与降级

**风险 1 · 中文字形与等宽网格的基线对齐**
最容易做砸的：中文用 Inter 落在 38 px 网格里时，行高与基线会和 JetBrains Mono 差 1–3 px，一串字看起来在"飘"。
**降级**：不靠字体度量。每个中文字放进 45.6 px 定宽的 inline-block（`width:45.6px; display:inline-flex; align-items:baseline`），基线由容器的 `line-height:52px` 统一决定，中文字自身加 `transform: translateY(-1px)` 光学修正。如果连 Inter 的中文回退都难看，就把终端里的中文改用系统无衬线（`font-family: Inter, "Noto Sans SC", sans-serif`）——**字号与格宽绝不改**，格宽是这套几何的地基。

**风险 2 · tether 的"恒长"在动画里被悄悄破坏**
如果 tether 用两个端点分别 tween，浏览器/引擎的插值会在中途给出非 58 px 的长度（端点各自走各自的曲线），观众会觉得线在"呼吸"——那就把整个记忆点毁了。
**降级**：tether **不参与任何端点动画**。它是一段固定尺寸（2 × 59 px）的 SVG，父容器 `.rig`（光标 + tether + 候选窗的组合）整体 `translate`，tether 相对 `.rig` 永远静止。也就是说：**跟着走的不是"候选窗"，是 `rig` 这个整体**。这一个决定同时解决了抖动、长度、和 30 fps 下的同步问题。（若引擎强制要求逐帧写坐标，就把候选窗与光标的 x 都量化到 `round(x/22.8)*22.8`，宁可牺牲 0.4 px 的平滑，也不许长度漂移。）

**风险 3 · 8 帧 vs 1 帧的延迟差在 30 fps 下看不出来**
0.267 s 的僵住是明显的，但 0.033 s（1 帧）的延迟几乎不可见，"服帖"的特质可能白做；而如果为了让观众看见而把 S3 的延迟也拉大，就变成了迟钝。
**降级**：延迟差不是靠"看见延迟"传达的，靠**看见距离恒定**。所以 S3 的 1 帧延迟只是实现细节，真正要守住的三条是：位移 100%、`expo.out` 无过冲、短线不伸缩。若担心观众无感，把 S1 的徒劳位移从 2.5% 提到 5%（29.5 px → 59 px），让"它动了但没用"更刺眼；**不动 S3**。

**风险 4（备用）· 拼音残影被误读成第二行 preedit**
23.200 s 那条 18% 的拼音残影有可能被看成"还在打字"。
**降级**：把它降到 12% 并加 `filter: blur(0.4px)`，仍不行就整条删掉，用 22.900–26.000 的纯静止 + 镜头缓退顶上。删掉它损失的是诗意，不是信息。

---

## 5 自评

| 评分项 | 自评 | 理由 |
|---|---|---|
| 开场钩子 | 22 / 25 | 第 0 帧就是坏掉的状态（红色 2 px 光标 + 空心字），没有一帧在"准备"；A2 靠 `$ ` 提示符与等宽字立刻说明"这是终端"。扣分在：陌生观众第一眼未必知道"空心字＝本该出现的字"，需要 0.5 s 才懂。 |
| 信息准确与密度 | 19 / 20 | 6 个信息点：①Wayland 不导出 `XMODIFIERS` ②fat 找已注册 XIM 服务补 `@im=fcitx`/`@im=ibus` ③已有值不覆盖 ④`XNFilterEvents` ⑤每次光标移动上报位置 ⑥候选窗是输入法自己画的（含 `fcitx5-remote --check -x; echo $?` → `0`）。逐条对上 README / faq / CHANGELOG / 源码行号。扣 1 分：`ibus` 只出现在标签逻辑里，屏上没有真的打出 `@im=ibus`。 |
| 运动设计与可实施性 | 21 / 25 | 三层齐、进出曲线有对比、迟滞/顺滑有量化（8 帧 vs 1 帧、2.5% vs 100%）；"从东西里生出来"用了三次（候选窗→机制行→tether→下划线）。扣分在：7 秒里有 0.333 s × 5 的等长停顿，节奏略规整，可能被读成"机械"；另外第 3 场建置只靠光标步进，动作语言偏单一。 |
| 视觉层级与排版 | 12 / 15 | 每行一个关键词、每屏一个焦点、全片无贴边。扣分在：**字号阶梯的"3 级 + 1 等宽"我做了妥协**——等宽家族用了 38 / 68 / 96 三个光学档（96 与 L2 同级），严格读规则可能算超标。 |
| 结尾记忆点 | 9 / 10 | 7 秒记忆点是"恒长 58 px 的线"，它只在这个产品上成立（换成不逐次上报 spot 的终端，这条线会自己长出去——第 1 场已经演过它长到 1,174 px）。收尾卡落到了名字 + 定位 + 地址，最后一帧下划线端头还亮着。扣 1 分：7 秒里五个词的落字与 S3 建置的落字动作相同，没有为记忆点单独发明一个只属于它的手势。 |
| 产品气质契合 | 5 / 5 | frameless、60% 不透明、`#242424`、全等宽、无一处玻璃拟态与 SaaS 发布会手势；唯一的"特效"是一条 2 px 的线。 |
| **合计** | **88 / 100** | |

**我最弱的一环**：字号阶梯。为了在 1200 px 宽的窗口里同时放下 38 px 的终端网格、68 px 的机制标题和 96 px 的 Δ 读数，我在等宽家族里开了三个光学档，这是对"≤3 级 + 1 个等宽"的一次解释性越界。如果要收紧，唯一的办法是把 Δ 读数降级到 38 px 并把机制标题压到 38 px 加粗——那会损失这两处的画面重量，我认为不划算，所以保留，并在此明确标出。
