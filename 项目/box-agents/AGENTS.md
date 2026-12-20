# AGENTS.md — box by Simular 云桌面操作总纲

> 适用对象：通过 `mcp__box__*` 工具（或等价 MCP 客户端）驱动本 box 的 AI agent。
> 本文件是**根目录总纲**。进入 `browser/`、`desktop/`、`network/`、`tasks/` 子目录时，
> 先读该目录自己的 `AGENTS.md`，它在本文件之上叠加更具体的规则；冲突时以更具体的为准。

## 0. 这是什么机器

- 这是**远端云电脑**，不是你所在会话的本机。名字一律小写 `box`，全称 `box by Simular`，
  禁止写成 "Box" / "Simular Box"。
- 系统：Ubuntu 24.04.5 LTS，XFCE 桌面，屏幕 **1280x800**（截屏默认缩放成 1024x640）。
- 工具名前缀 `mcp__box__*`；`box_*` 系列管理 box 生命周期，其余工具作用于 box 本身。
- 相对文件路径解析到云桌面 `/workspace`；`shell` 是**同一个持久 bash 会话**（cwd /workspace）。
- 37 个工具分四层：**box 管理 / 命令行与文件 / 浏览器 / GUI 桌面**。

## 1. 工具选型优先级（强制）

先按任务类型选层，不要一层用到底：

1. **命令行能做的，绝不开 GUI，也不要在代码里重建文档**
   → `shell`、`read_file`、`write_file`、`edit_file`、`list_dir`、`browser_fetch`（只读网页）。
2. **桌面 App 的菜单、开关、对话框、设置、另存为、Preferences**
   → `gui_plan`：一次调用写完整计划，不要先看了再规划。
3. **循环处理很多条目、跨 App 搬数据、单条 gui_plan 装不下的逻辑**
   → `script_run`（Node 24 ES module，`import * as desk from '/opt/desk/lib/desk.mts'`）。
4. **一次性的"看一眼"、一次无法命名的点击**
   → `screenshot`、`computer_state`、`computer_act`。
5. **网页上要点击 / 输入 / 登录 / 填表**
   → `browser_*` 系列（见 `browser/AGENTS.md`）。
6. **同一处 gui_plan 步骤连续失败两次**
   → 停下来用 `computer_state` 看实际状态，再修计划或改用 `computer_act`。

## 2. 开工前必做

- 需要唤醒：`box_ensure` / `box_wake`（hibernated → running 需数秒；新建更久）。
- 需要人参与的步骤（登录、2FA、验证码、captcha、付款）：
  用 `box_status` 取 `view_url` 交给用户，**等待用户明确说"好了"再继续**，不要自己猜验证码。
- 别假设焦点稳定：另一个 agent 也在驱动这台桌面，前窗与键盘焦点可能在两次调用之间变化。
  `browser_click` 返回里就带这条警告。

## 3. 三条硬规则

1. **数字照抄源头精度**，不要凭印象改写、不要四舍五入后再用。
2. **收尾必须验证结果**：在目标 App 里看一遍，或渲染/截屏确认；
   如果任务说"输入之后还会变"，要等待并复查。
3. **交付物路径**：用户指定了就写指定路径；没指定写到用户 home（`/home/user`），
   **不要默认丢在 `/workspace`**。

## 4. 权限与安全

- `box_delete`、`box_upgrade` 需要 `confirm: true`；执行前先跟用户确认。
- 编辑"某个 App 正打开着的文件"：要么在 App 里改，要么先关掉 App 再改。
- 用户的明确约束 > 你的优化判断。有歧义时**一次性把所有问题问完**，不要挤牙膏。
- 绝不把凭据/token 写进日志、回复或提交内容。
- 注册、提交表单、发消息、支付等**有真实外部副作用**的动作：
  先填好、截图给用户确认，得到明确授权才点提交。绝不自行编造身份信息。

## 5. 已知环境事实（实测，2026-11-10）

这些是本节点的硬约束，做方案前先读，别重复试错：

- **无公网网卡**：只有 `lo` 与 link-local `cbonline` (169.254.1.1/32)。
- **所有出站流量强制走本机 HTTP 代理 `127.0.0.1:3128`**（另有 SOCKS 1080 / VNC 5900 / 7443）。
- **裸 TCP/UDP 直连全部被禁**，ICMP 无 `cap_net_raw`（`ping` 直接报权限错），无 IPv6。
  工具箱里没有 `dig` / `traceroute` / `mtr` / `/usr/bin/time`。
- 出口身份：`136.71.23.57`，美国 Iowa / Council Bluffs，**AS396982 Google LLC**（GCP us-central1），
  Cloudflare 落点 `ORD`，`warp=off`，`gateway=off`。IP 稳定、未被标记 proxy/hosting 滥用。
- 海外站点 TTFB 中位 59–89 ms；**中国大陆站点明显绕路**（百度 TTFB 中位 834 ms，约 10 倍）。
- 下载带宽实测 ~29 MB/s（10 MB 样本），1 MB 小样本 ~6.7 MB/s。
- DNS 由本机 `systemd-resolved` 缓存接管，中位 0.0–0.2 ms，别拿它当外网延迟指标。
- 机器规格：2 vCPU (Xeon Platinum 8581C @2.10GHz)、3.79 GiB 内存、**无 swap**、20 GiB overlay 磁盘、
  `ulimit -n 1024`。别跑重计算或大量并发进程；Chrome 开着时内存余量有限。
- MCP `tools/call` 稳态往返中位 **~610 ms**（min 584 / max 1193），首次冷调用可达 **7.2 s**。
  浏览器 `browser_fetch` 在 Chrome 刚启动时可能因 CDP 未就绪失败并耗时 ~55 s，重试即可。

细则见 `network/AGENTS.md`。

## 6. 子目录索引

| 目录 | 何时读 |
|---|---|
| `browser/AGENTS.md` | 任何 `browser_*` 调用、网页表单、登录、CDP 相关 |
| `desktop/AGENTS.md` | GUI 点击、截屏、`computer_act`、`gui_plan`、`script_run`、`desk` |
| `network/AGENTS.md` | 测速、出口 IP、代理、连通性、下载、国内站点判断 |
| `tasks/AGENTS.md` | 任务编排模板、注册/填写类任务的安全流程、收尾清单 |

## 7. 维护约定

- 环境事实变了（镜像升级、出口 IP 变化、工具增删）就更新对应段落，并**写明实测日期**。
- 每条"坑"都应带：现象 → 根因 → 可复制的正确做法。不要只写结论。
- 本套文档只描述**已实测**的行为；推测必须显式标注"未验证"。
