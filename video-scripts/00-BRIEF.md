# 通用简报：fat 终端 · 介绍视频脚本比赛

> 所有参赛子代理必读。你只写**脚本（Markdown 文档）**，不写 HTML、不渲染视频、不改产品仓库。

## 1. 产品事实速查（只能写这里有的、或你到仓库里核实过的）

产品仓库：`/home/lancetfish/code/st`（只读，不得修改）。版本 0.2.1。

- **名字**：`fat`。README 里说全称是 *fuck al termial*（原文如此，含拼写错误）。
  → 屏上**不要**出现这句脏话原文；可以点到为止地玩梗（"the name is a joke"），保持 PG。
- **是什么**：一个跑在 Linux / X11 或 XWayland 上的小型终端模拟器，基于 suckless 的 `st`（`st` 又基于 Aurélien APTEL 的 `bt`）。
- **技术骨架**：纯 C + Xft + XRender。**没有 OpenGL，没有 GUI 工具包**。全仓库约 6,700–7,000 行 C（`st.c` 3217 / `x.c` 2567 / `graphics.c` 873 / `trail.c` 98）。
- **Kitty 静态图形**：终端里直接显示内联 PNG / RGB / RGBA 图片，带透明、缩放、裁剪、分层、随滚动。支持的是 Kitty 图形协议的 **direct-stream 子集**：能力探测、分块、zlib 压缩、可复用 placement、删除。**不支持**：本地文件传输、共享内存传输、图片动画、Unicode 占位符、相对定位、索引色。也不做 Sixel、不做 Kitty 键盘协议。客户端示例：`kitten icat --transfer-mode=stream ./image.png`（`kitten` 只是示例客户端，不是依赖）。默认图片缓存上限 32 MiB。
- **光标拖尾**：光标本身**立即到位**，拖尾在最多 **220 ms** 内收窄并淡出；触达 **18 格**；不透明度 **0.70**。静止时**不调度任何动画帧**（不烧 CPU）。`fat -N` 可关闭。
- **Foot 风格默认值**（Foot 不是依赖）：无标题栏、Foot 的 dark starlight 配色、默认背景 **60% 不透明**、装了就用 BitstromWera Nerd Font Mono **20 pt**，否则回退普通等宽字体。`fat -A 1` 变不透明。
- **配色（逐字准确）**：底 `#242424`；前景 `#e6e6e6`；白 `#ffffff`；蓝 `#24acd4`；浅蓝 `#5dc5f8`；青绿 `#13c299`；绿 `#47b413`；黄 `#e3c401`；粉 `#f2affd`；红 `#f62b5a`；灰 `#616161`。
- **回滚**：主屏最多 **1,000** 行；滚轮或 `Shift`+`PageUp/PageDown`；一打字就回到实时输出。**没有**交互式搜索，**没有** resize 回流。
- **字号**：`Ctrl` `+`/`=`/`-` 每次 **0.5 pt**，`Ctrl 0` 复位，`Ctrl`+滚轮同效，Caps Lock 开着也管用。
- **复制粘贴**：`Ctrl Shift C/V`；`Shift Insert` 或中键贴主选区。
- **`Ctrl Shift N`**：在当前目录新开一个终端。
- **输入法（亮点）**：走 XIM。Wayland 会话常常只导出 `GTK_IM_MODULE`/`QT_IM_MODULE` 而没有 X11 客户端需要的 `XMODIFIERS`，所以 fat 会自己找已注册的 XIM 服务，在会话没设时补上 `XMODIFIERS=@im=fcitx` 或 `@im=ibus`；会话已有的值**不覆盖**。还会向输入法索要额外事件需求（`XNFilterEvents`），并在**每次光标移动时上报光标位置**，让候选窗跟着文字光标走，而不是卡在开窗时的位置。→ 中文/日文输入在 X11 / XWayland 上能用。
- **配置**：`config.def.h` → 首次 `make` 生成 `config.h`，改完重编。**不解析 Foot 的配置文件**。`fat -c foot` 可复用合成器里匹配 `foot` 的窗口规则（改的是 X11 window class，不是 `TERM`）。
- **TERM**：`fat-256color`；terminfo 来自 `fat.info`；`FAT_TERM=st-256color` 可兜底。
- **构建体验**：缺开发包时 `make` 直接列出缺哪些包、按发行版给安装命令（Fedora / Debian / Ubuntu），而不是抛一屏编译器报错。
- **测试**：`make check` 测拖尾几何；`make check-x11` 用 Xvfb + Python 跑终端应答与像素回归。
- **许可**：MIT/X。仓库 `github.com/liyutongzuishuai/fat`。
- **诚实边界**（可以拿来建立信任，别当卖点堆砌）：无标签页/分屏（st 家族一贯如此）、无图片动画、无 Sixel、无回滚搜索、Win/Mac 不支持——它是 X11 的东西。

**禁止**：编造功能（如 GPU 加速、AI、云同步、插件市场、Windows 版）、贬低具体竞品名、把"不支持"说成"支持"。数字必须与上面逐字一致。

## 2. 视频规格（硬约束）

- **1920×1080，30 fps，总长 30–40 秒**（写清确切总时长）。无音轨：**必须静音可懂**——屏上文字自己承载全部信息。
- 交付物是**脚本**，最终由编程模型用一份**自包含 HTML** 实现（givemotion 运行时）。所以：
  - 不许有外部资源（无网络图、无真录屏、无视频、无音频、无 3D 模型、无 emoji）。
  - 屏幕里的终端/编辑器/图表面板全部是 **HTML+CSS 画的仿 UI**，脚本要写清它长什么样、由什么元素组成。
  - 只许用内置字体：`Inter`、`JetBrains Mono`、`Playfair Display`、`Space Grotesk`、`Bebas Neue`、`Nunito`、`Caveat`。
  - 运动只用 CSS/JS 能做的：`transform`（translate/scale/rotate）、`opacity`、`filter: blur/brightness`、`clip-path`、SVG `stroke-dashoffset` 描线、`textContent` 数字滚动。
  - 引擎能力（写脚本时可引用，编程模型看得懂）：`gm.timeline(scope)` 的 `.from/.to/.fromTo`（时间单位秒、可 `stagger`、可 `draw`、可 `textContent` 计数）；场景切场 `data-transition="push-left 0.5 expo.out"` 支持 `push/cover/whip/wipe`+方向、`diagonal`、`iris`、`zoom`、`zoom-through`、`flip`、`dip`、`blur`、`fade-up`、`fade`、以及 **`morph`**（同名 `data-morph` 的元素跨场飞过去）；`data-sequence`/`data-cuts` 排场景；`data-split="chars|words"`；`data-type`、`data-scramble`、`data-count`、`data-camera`（push/float/shake）、`data-parallax`；`gm.fly`。
  - easing 名用 GSAP 风格：`expo.out`、`power3.out`、`back.out(1.6)`、`sine.inOut`、`power2.in`。

## 3. 运动设计硬要求（会被评分）

1. **每个节拍只有一个主角**，主角比次要素大 ≥1.6 倍，次要素更暗、更晚到、动得更少。
2. **每行字都有一个关键词**（色彩/字重/尺寸对比或手绘下划线），一行最多一个。
3. **东西从东西里生出来**：新元素从已经在屏上的元素派生（光圈挤成三个点、标题的横杠滑下去变成下划线、logo 的方块变成结束卡的标记），不要凭空出现。
4. **进出对比**：进场减速（`expo.out` / `back.out`）、出场加速（`power2.in`）且比进场短 60–70%；落地后有 0.4–1 s 的静止可读停顿；绝不整屏元素同一速度同一条曲线。
5. **拉镜头=叫你看**：只推向接下来要读的东西；离开场景靠横向推/甩/擦除或元素带过场，不要靠淡出。
6. **每次英雄动作三层**：主运动 + 卖感觉的次级细节（快时虚焦、辉光、影子、落地回弹、撞击光环）+ 环境微动（背景光斑慢漂、缓慢推镜）。
7. **第 0 帧就是钩子**；画幅边缘不许切到字；标题 96–200 px，正文 ≥36 px。
8. 每个元素都有"一生"：进 → 可读地停 → 退或交给下一个。
9. 只用 transform/opacity/filter/clip-path 做动画，不动 layout 属性。

## 4. 脚本文档格式（严格照做）

```markdown
# 作品 <编号> · <标题> — <一句话定位>

- 时长 / 分辨率 / fps / 场景数
- logline（一句话卖点，≤20 字）
- 色板 tokens（十六进制，来自产品色板，标出谁是 accent）
- 字体与字号阶梯（≤3 级 + 1 个等宽）

## 0 设计方向
look / 字系统 / 运动语言 / 声音策略（无音轨下的节奏处理）

## 1 分镜表
| # | 起止(s) | 画面（谁在屏上、什么层级） | 屏上文字（逐字） | 运动（元素 → 属性 → 时长 → easing） | 出场转场 |

## 2 逐场景实现说明
每个场景：DOM 结构建议（语义化 class 名）、关键 `gm.timeline` 调用（带时间与 easing）、
该场景的"三层"分别是什么、可读停顿在哪。

## 3 关键静帧（style frames）
选 2–3 个 hold，描述它们作为海报成立的理由（焦点/层级/留白）。

## 4 实现风险与降级
最容易在 HTML 里做砸的 3 个地方 + 降级方案。

## 5 自评
按评分表给自己打分，并指出自己最弱的一环。
```

**评分表**（你和评委用同一张）：开场钩子 25 / 信息准确与密度 20 / 运动设计与可实施性 25 / 视觉层级与排版 15 / 结尾记忆点 10 / 产品气质契合 5。

## 5. 纪律

- 屏上文字极简：单屏 ≤14 个英文词；不许出现整段话。标语要能被记住。
- 数字逐字引用（220 ms、18 cells、1,000 lines、60%、32 MiB、20 pt、0.5 pt、~7k lines）。
- 不要写"渲染命令""播放地址"，也不要生成 HTML 文件。只交 Markdown 脚本。
- 输出文件写到 `/home/lancetfish/Documents/deepseek-harness/default-workspace/video-scripts/` 下你被指定的文件名。
- 中文写脚本（屏上文字用英文，除非你的角度明确要求中文画面）。
