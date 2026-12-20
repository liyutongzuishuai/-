# 最终交付说明

> 交付人：slide-builder（nav-apps-report / t8 集成）｜ 交付日期：**2026-10-04**
> 上游：t1–t3 调研 → t4 规格 → t5 实现 → t7/t10 两轮评审 → t9 修复 → t8 集成

## 1. 交付物

| # | 路径 | 说明 |
|---|---|---|
| 1 | `nav-report/nav-apps-report.univer` | Univer 演示文稿。Slide Unit「国内导航软件对比」(unitId `u-mutks4p4-0caten`)，960×540，**11 页**，worktree `wt-mutks0so-zmik2v`（状态 `ready`，headRevision **33**，即通过 t10 评审的冻结版） |
| 2 | `nav-report/国内导航软件对比工作报告.pptx` | 由上述 Slide Unit 经 `univer_export` 导出的最终 PPTX，11 张幻灯片，53,388 字节 |

校验值（sha256）：

```
504675df2efe2407d62e6305d7e4e29c528c4b5c595ecd5ddfbfea549483706f  nav-report/国内导航软件对比工作报告.pptx
88d5b90ab71264c7b2476fa57c8171020f2928088f6b745a72c08321066cc4caa  nav-report/nav-apps-report.univer
```

导出命令（可复现）：

```
univer_export(file=nav-report/nav-apps-report.univer,
              unitId=u-mutks4p4-0caten,
              worktreeId=wt-mutks0so-zmik2v,
              output=nav-report/国内导航软件对比工作报告.pptx)
```

交付目录内**只有一份 pptx**（t9 期间产生的中间产物 `nav-report/nav-apps-report.pptx` 已在校验通过后删除，删除前已用 `realpath -e` 确认绝对路径）。

## 2. 页序（与 spec.md 逐页一致）

| 页 | 内容 | 结构 |
|---|---|---|
| P1 | 封面 | hero 深色全幅 |
| P2 | 执行摘要：四款产品，四句话 | 四宫格卡片 + 推荐条 |
| P3 | 对比对象、方法与局限 | 三栏信息栏 + 局限条 |
| P4 | 广告与商业化：强度排序与关闭成本 | 五列对比表 + 排序条 |
| P5 | 稳定性与性能：行业基线 vs 公开事故 | 横向时间线 + 基线带 |
| P6 | 导航核心能力：五个场景的差异化 | 5 条横向泳道 |
| P7 | 功能生态与体验：四种生态位 | 四列纵向清单 |
| P8 | 市场数据与用户口碑：高份额与高争议并存 | 左右双面板 |
| P9 | 综合评分矩阵（8 维度加权） | 纯数字矩阵 |
| P10 | 选型建议：按场景给出首选与备选 | 决策树 6 分支 |
| P11 | 风险、局限、后续建议与来源清单 | 分组编号清单 |

## 3. 评审与验证结论摘要

| 环节 | 结论 |
|---|---|
| t7 第 1 轮评审 | needs_revision，findings F1–F7 |
| t9 修复 | F2–F7 + L1 全部关闭（详见 `nav-report/visual-check.md` §6） |
| t10 第 2 轮评审 | **verdict = pass**（报告：`nav-report/review/review-round2.md`） |
| t6 独立验证 | PASS；新发现 L1（P11 缺 15 处全角冒号）已在 t9 修复 |
| t8 集成校验 | 见下 §4，全部通过 |

t10 的关键独立复算结论（与实现方自报逐位一致）：四家深变体 `#1E4FD6` / `#C0272D` / `#0B7A3D` / `#96590A` 在白底 6.68 / 5.88 / 5.43 / 5.63:1、在胶囊底 `#E8F0FF` 5.83 / 5.14 / 4.74 / 4.92:1，均 ≥4.5:1；58 处深变体仅出现在 text/tspan，图形填充仍用 spec 原色；未声明色值 0 个。

## 4. t8 集成校验原始输出

### 4.1 包结构（`unzip -l`）

```
47 files，其中 ppt/slides/slide1.xml … slide11.xml 共 11 个
ppt/slideLayouts/ 8 个、ppt/slideMasters/ 1 个、ppt/theme/ 1 个、
[Content_Types].xml、_rels/、docProps/ 齐备
```

### 4.2 spec §3.7 复核（脚本 `nav-report/pptx-verify.py`，退出码 0）

```
A. 页数            pptx 幻灯片数 = 11（期望 11）                      PASS
B. 文字未被截断     491 个 SVG 文本片段逐页全部上屏，丢失 0             PASS
C.1 字号保真       每页 SVG font-size(px) 均出现在该页 run 的 sz 中      PASS
C.2 无自动缩放     带 fontScale 的 normAutofit / spAutoFit = 0 处       PASS
D. 冻结版标记      F7 图例 / L1 冒号 / F6 单行 / F5 口径 /
                   F2 四个深变体 均在场；旧色 B8760A 残留 0 次；
                   F4 未声明底色 FEF4E4 / E8F5EE 残留 0 次             PASS
```

> 复算说明：本脚本首版在 D 段出现 6 个假阴性，原因是①检索了**原始 XML**（相邻 run 之间夹着标签，跨 run 短语无法匹配）而非拼接后的文本 run；②OOXML 的 `<a:srgbClr val="RRGGBB"/>` **不带 `#` 前缀**。已修正脚本并重跑，修正后全项通过。此处如实留档，供复核者判断「通过」的可信度。

导出阶段未修改 `.univer` 内容：`univer_status` 复核 headRevision 仍为 **33**、worktree 仍为 `ready`、`trunk.units` 为空（与 t5 基线一致）。

## 5. 已知局限

### 5.1 数据时效性

- 全篇数据窗口为 **2024-01 ～ 2026-10**，检索与抓取完成于 **2026-10-04**。导航类产品的广告策略、版本与份额变动频繁，**本报告结论仅对该时间窗有效**。
- 开屏广告在 2026 年走完「泛滥 → 2026-06 三家连夜下架 → 2026-08 百度/高德回流」的完整循环，属**脉冲式整改**，不能把 2026-06 的清零当稳态。
- 高德「启动耗时降低 65% / 内存 50% 收益」为 2020–2021 年厂商自述数据，**不代表当前性能**，页面已标注「机型与系统均已过时」。

### 5.2 无法核实项（页面均按 spec 原样标注「暂无公开可靠数据」）

| 缺口 | 位置 |
|---|---|
| 腾讯地图单 App 月活（QuestMobile TOP30 未入榜，仅知低于 6.27 亿门槛） | P2 腾讯卡片、P8 口径清单 |
| 偏航重算速度（四家均无公开量化数据） | P5 节点 6 |
| 四家 App 级崩溃率 / 卡顿率 / 长时间导航耗电与内存绝对值 | P3 局限②、P11 风险①；P5 仅能用 Bugly 全行业基线（非地图 App 专属） |

其他需注意的口径问题：月活存在 3 种口径（去重全景生态 / 单 App / DAU），**禁止跨口径比较或求平均**；花瓣地图官方定位为出境地图，与其余三家**不同尺**，国内评分以「中国大陆日常导航」为前提；台湾数发部检测结论在台湾法规与地缘语境下作出，不能外推为大陆用户日常体验评价。

### 5.3 设计与实现层面的已知取舍

- **P5 填充率 73.2%**：同口径下 P4/P6 约 92%。成因是 **P5 为纯文字 + 细线结构，没有任何填充容器**（P4 有表格网格、P6 有 5 条 `#F2F5FA` 泳道底色），在同等文字量下像素覆盖率天然更低；而「不新增元素」是 captain 的硬约束，故该差距在当前约束下无解。已按 captain 改定的标准验收：**最大连续空白带 34px ≤ 约 50px、无显眼空洞**（修复前为 110px 单一空洞）。t10 以视觉间隙口径测得 52px，差异属测量口径不同（基线间距口径 44px），已留档且未据此判失败。
- **局部字号低于 spec 0.4 的 token**：spec 规定「超限只能删字，禁止缩字号」，但 spec 自身写定的多处文案在给定列宽下必然溢出（如 P7 产品头带 25 字对 T5 的 14 字上限、P5 时间线节点 16 字对 144px 节距）。因文案为逐字必抄不可删改，选择保结构、保全文案、局部下调字号（P4 表格 8px 经契约明文允许；其余 8–11px），以保住「无出界 / 无溢出 / 无重叠」硬指标。
- **字体族**：spec 首选 `Source Han Sans SC`，本机无该族名；统一声明 `Noto Sans SC`，`fc-match` 解析为 `Noto Sans CJK SC`（与 Source Han Sans 同源同设计）。
- **产品色深色变体**：spec 0.2 的四家产品原色作正文时对比度不足（花瓣 `#F5A524` 白底仅 2.04:1）。经 captain 批准改用四家同层级深变体（仅用于产品色文字，图形填充仍用原色）。因 spec.md 已冻结且归 report-author，该变体记录在 `nav-report/visual-check.md` §6.1 与 captain 裁定中，**未回写 spec.md**。
- **P11 按列宽折行**：风险卡 424px 宽内最长条目 8px 下约 416px > 400px 可用宽，折行确为列宽所迫，**未增删任何字符**；同样因 spec 冻结未回写，记录在 `visual-check.md` §6.4。

### 5.4 未做的事

- **pptx 的二次渲染视觉复核**：本次只做了结构化校验（文本完整性 + 字号保真 + 无 autofit），未把 pptx 导回后重新渲染截图比对。按 captain 口径，如需该级证据应另开任务。
- **未 merge worktree**：内容仍留在 `wt-mutks0so-zmik2v`（`ready`），`trunk.units` 为空。合并需用户/captain 明确指示。

## 6. 交付目录清单

```
nav-report/
├── 国内导航软件对比工作报告.pptx   ← 最终交付（11 页）
├── nav-apps-report.univer          ← 最终交付（Slide Unit 国内导航软件对比）
├── spec.md                         ← 逐页规格（t4，唯一制作依据）
├── visual-check.md                 ← 八项视觉检查 × 11 页 + 两轮修复台账
├── DELIVERY.md                     ← 本文件
├── contrast-check.py               ← WCAG 对比度复算脚本
├── pptx-verify.py                  ← 导出物 §3.7 复核脚本
├── research/                       ← ads.md / tech.md / ux.md（t1–t3）
├── svg/page-01..11.svg             ← 11 页源文件（编译输入，全部保留）
├── render/page-01..11.png          ← 11 张 1920×1080 渲染图
├── review/review-round2.md         ← t10 评审报告
└── verify/                         ← t6 独立验证报告
```
