# 项目分析报告 — 插件设置收纳 (dsh-plugin-organizer)

> 分析对象：`/home/lancetfish/Documents/deepseek-harness/default-workspace/plugin-organizer`
> 分析方法：逐文件阅读源码 + 实际运行测试套件 + 交叉核对 README。**所有结论均有源码或命令输出作为证据**，未采信未经代码验证的宣传性描述。

## 1. 项目识别结果

| 项 | 值 | 证据 |
|---|---|---|
| 中文名 | 插件设置收纳 | `locale/zh.json` → `meta.title` |
| 英文名 | Plugin Settings Organizer | `locale/en.json` → `meta.title` |
| 包名 / 版本 | `dsh-plugin-organizer` / `1.0.0` | `package.json` |
| 项目类型 | DSH Web 客户端界面插件（浏览器侧自注册 bundle + 宿主侧占位） | `client.js`、`index.js`、`package.json` 的 `dsh` 字段 |
| 主要用途 | 把「插件添加的设置入口」整体收纳到设置导航下方，用一条带计数的分割线与官方自带设置分栏 | `client.js` 的 `planNav` / `buildCss` |
| 许可 / 作者 | MIT / liyutongzuishuai | `package.json`、`LICENSE` |
| 开源地址 | github.com/liyutongzuishuai/plugin-organizer | `package.json` `repository`、`git remote -v` |
| 代码规模 | `client.js` 209 行、`index.js` 2 行、`test-organizer.mjs` 179 行 | `wc -l` |
| 运行依赖 | **零第三方运行时依赖** | `package.json` 无 `dependencies` / `devDependencies` |

一句话定位：**一个约两百行、零依赖、纯样式实现的设置导航收纳插件**。它解决的不是功能缺失，而是「设置项来源混杂、缺乏分组」的信息架构问题。

## 2. 目录结构与文件职责

```
plugin-organizer/
├── client.js            # 浏览器端全部逻辑：来源判定 / 位次计算 / 样式生成 / 装配
├── index.js             # 宿主端空实现（占位 Loader 行）：export function apply() {}
├── cordis.patch.yml     # Loader 插入行：- insert: id: plugin-organizer
├── locale/{zh,en}.json  # 插件标题与描述（插件市场/设置内展示）
├── icon.svg             # 64×64 图标：三条递减的横条（本项目视频配色的来源）
├── test-organizer.mjs   # 离线测试：34 条断言
└── package.json         # dsh.bundle.patch + dsh.client{platform:web, immediately:true}
```

被忽略的目录：`.git/`（版本历史）、`node_modules/`（本项目不存在，无依赖）。

## 3. 技术栈（均为代码验证所得）

- **加载形态**：浏览器全局挂载的自注册模块。`window.__ModuleLoader__.load({ id: '@local/plugin-organizer', factory })`（`client.js:1`）——不经过打包器，无构建步骤。
- **插件框架**：cordis 风格插件上下文 `ctx`：`ctx.effect(fn, label)`（生命周期）、`ctx.slots`（插槽注册账本）、`ctx.locale`（多语言服务）。依赖通过 `inject: ['slots','locale']`（`client.js:7`）声明。
- **样式方案**：运行时生成纯 CSS 文本并写入单个 `<style>` 元素（`client.js:173` 起），配色全部使用宿主主题令牌 `var(--dsw-alias-*)`，因此自动适配明暗主题。
- **布局算法**：复用宿主导航容器的纵向 flex 语义，用 `order` 属性分层，不插入任何 DOM 节点。
- **测试**：Node 原生 ESM + 手写断言函数，无测试框架；通过 `__internals`（`client.js:199`）暴露纯函数以便离线验证。
- **包清单**：`type: module`；`exports` 映射 `.` → `index.js`、`./client` → `client.js`、`./locale/*.json`、`./icon`；`files` 白名单控制发布内容。

## 4. 核心模块与算法

### 4.1 来源判定 `isThirdParty(entry)`（`client.js:30`）
1. `optionsOf(entry)`（`client.js:22`）兼容两种形状：账本条目 `{ options: {...} }` 与裸 options 对象——后者让纯函数在无服务环境下可测。
2. 读 `options.registrant`（注册包名）。以 `@deepseek-ai/` 前缀 → 发行自带；其他任何作用域或裸包名 → 用户安装的插件。
3. `registrant` 缺失时回退到官方 section id 白名单 `SHIPPED_SECTION_IDS`（`client.js:13`：account / general / models / plugins / agent-presets）。

判定依据是**注册来源**而非 id 猜测，因此第三方插件即使占用了官方风格的 id 也不会被误判为官方。

### 4.2 位次计算 `planNav(entries)`（`client.js:49`）
- 将每个注册项投影为 `{id, registrant, order, registeredAt, thirdParty}`，`registeredAt` 记录原始下标。
- 排序：`(order 升序) || (registeredAt 升序)` —— **第一键是声明权重、第二键是注册先后**，这与设置外壳渲染顺序完全一致（`client.js:43` 注释明确此意图）。
- 输出 1-based `pluginPositions`（即真实 DOM 中的 `nth-child` 值）、`firstPluginPosition`（分割线锚点）、`builtInCount`、`pluginCount`。

### 4.3 样式生成 `buildCss(plan, label)`（`client.js:103`）
生成的规则（选择器统一约束在 `[data-shortcut-modal="settings"] [class*="navList"]`，只影响设置对话框）：
- 所有行 `order: 1`；插件行 `order: 2` → 两集团。
- 第一条插件行追加 `margin-top:34px; border-top:0.5px solid var(--dsw-alias-border-l2); position:relative`。
- 该行 `::before` 显示计数标题：`left:12px; top:-20px; font-size:11px; color:var(--dsw-alias-label-tertiary)`，带 `text-overflow:ellipsis`。
- `pluginCount === 0` 时返回空字符串（`client.js:104`）——无插件即不产生任何样式，天然安全降级。

**关键技术决策**：分割线没有做成容器 `::after` 伪元素项。因为 Chromium 会忽略 flex 容器生成内容上的 `order`，伪元素无法被排序到两个集团之间，只能改为「画在第一条插件行上 + 绝对定位标题」。该决策在源码注释（`client.js:95-101`）与测试断言中双重固定。

### 4.4 装配与增量更新 `apply(ctx)`（`client.js:149`）
- 注册双语字典（命名空间 `pluginOrganizer`，键 `navGroup` / `navGroupCount`，后者含 `{count}` 占位符）。
- 第二个 effect 注入 `<style data-plugin-organizer="nav-groups">` 并执行首次 `rebuild()`。
- 订阅 `ctx.slots.subscribe('settings.section', rebuild)` 与 `ctx.locale.subscribe(rebuild)` → 装/卸插件或切换语言时自动重算，无需重启。
- `setTimeout(rebuild, 0)` 与 `setTimeout(rebuild, 400)`（`client.js:185`）兜底引导期竞态：晚注册的分区也能被纳入。
- 返回清理函数：退订、清定时器、移除 `<style>`。

### 4.5 宿主侧
- `index.js` 仅 `export function apply() {}`——有意留空，因为渲染完全由 Client 半边负责，宿主侧只需一个可被 Loader 识别的行。
- `cordis.patch.yml` 通过 `insert` 向 Loader 配置插入 `id: plugin-organizer` / `name: dsh-plugin-organizer`。

## 5. 工作流程（时序）

1. Loader 读取 `cordis.patch.yml`，插入本插件行并解析 bundle。
2. 宿主执行 `index.js#apply`（空实现，占位）。
3. 浏览器加载 `client.js`，通过 `__ModuleLoader__` 注册工厂。
4. 依赖 `slots`、`locale` 就绪后调用 `apply(ctx)`。
5. 注册字典 → 注入 `<style>` → 首次 `rebuild`。
6. `rebuild` 链路：`slots.entries('settings.section')` → `planNav` → `caption(plan)` → `buildCss` → 写入 `style.textContent`。
7. 注册清单 / 语言变更 → 订阅触发 → 重新计算并重写样式。
8. 插件卸载 → 清理函数退订、清定时器、移除样式元素。

## 6. 实测数据（本机真实运行）

- `node test-organizer.mjs` → **34 条断言全部通过**（`all assertions passed`）。
- 测试夹具使用 15 行真实注册数据：**5 行官方 + 10 行插件**。
- 插件行位次：`[5, 7, 8, 9, 10, 11, 12, 13, 14, 15]`（1-based nth-child）。
- 追加一个新插件后：断言验证样式自动变为 11 条计数、且出现 `:nth-child(16)` 规则。

> **准确性说明**：README 第「开发与测试」节声称「40 项断言」，但实测脚本输出 34 条断言。本视频采用**实测值 34**，不采用 README 的 40。

## 7. 设计亮点

1. **零 DOM 侵入**：只增加一个 `<style>` 元素，不改宿主节点、不替换任何官方组件，因此官方设置面板的开关、快捷键、首次引导、断线重连行为全部保持原样。
2. **失败即降级**：宿主若改动导航类名，最坏结果是分割线不再显示，而不会报错或破坏界面。
3. **纯函数内核**：判定、位次、样式生成三段均为纯函数，配合 `__internals` 暴露，使 34 条断言可在 Node 中离线跑完，无需浏览器。
4. **复用宿主既有语义**：不新建分组容器，而是借用 flex `order`，把「分组」表达为排序而非结构，规避了与宿主渲染逻辑的冲突。
5. **本地化与计数联动**：计数通过 `{count}` 模板注入，中英文共享同一套键（测试有专门断言）。
6. **生命周期完整**：effect 清理函数覆盖订阅、定时器、样式节点三类副作用。

## 8. 局限与风险（谨慎表述）

- 依赖两个宿主内部常量：设置对话框属性 `data-shortcut-modal="settings"` 与类名片段 `navList`；宿主改名会导致静默失效（源码注释与 README 均承认此风险）。
- 依赖主题令牌 `--dsw-alias-border-l2` / `--dsw-alias-label-tertiary`，若宿主移除令牌，分割线与标题将失去颜色。
- 声明仅适配 dsh `0.2.x` Web 客户端。
- 无图形化配置项：行为固定，不接受用户调整分割线位置或样式。

## 9. 视频叙事映射

| 场景 | 主题 | 取材 |
|---|---|---|
| S1 | 开场 | 项目名、icon.svg 三横条、英文副标题 |
| S2 | 问题 | 15 行真实注册清单中 5 官方 / 10 插件交织 |
| S3 | 方案 | 行下移 + 分割线 `插件提供 · 10` 的前后对比 |
| S4 | 架构 | package.json / cordis.patch.yml / index.js / client.js / slots+locale |
| S5 | 来源判定 | `isThirdParty` 与白名单回退 |
| S6 | 位次计算 | `planNav` 稳定排序与 nth-child 位次 |
| S7 | 引擎细节 | `buildCss` 与 Chromium 忽略 ::after order 的绕行方案 |
| S8 | 实时与双语 | 订阅重算、计数 10→11、中英文标题切换、卸载清理 |
| S9 | 质量 | 34 条断言通过的终端演示 |
| S10 | 结尾 | 项目名、开源地址、MIT |
