# AGENTS.md — GUI 桌面工具

> 叠加在根目录 `../AGENTS.md` 之上。涉及点击、截屏、窗口、菜单、对话框时必读。

## 坐标系（最容易错的地方）

- 物理屏幕 **1280x800**；`screenshot` / `computer_state` 默认缩放成 **1024x640** 图片。
- `computer_act` 的 `x,y` 单位是"**你最近一次看到的截图里的像素**"，不是物理像素。
  按 1024x640 的图给坐标即可，工具自己换算。
- `max_edge: 0` 可取全尺寸，此时坐标也随之变化；换 scale 后必须重新取坐标。
- `desk` 的 `at {x,y}` 用**屏幕物理像素**，与 `computer_act` 不是同一套坐标，别混用。

## 点击：优先用坐标，别依赖元素索引

实测（`mcp__box__computer_act`）：

| 方式 | 结果 |
|---|---|
| `{"action":"click","x":512,"y":608}` | ✅ `Sent click at screenshot point (512,608) (desktop scope)` |
| `{"action":"click","element":1}` | ❌ `no element list yet; call computer_state first` |

元素索引失败时，即便在**同一 MCP 会话**里紧接着刚调过 `computer_state`（返回了
`[0] Google Chrome [1] Terminal [2] Files` 及各自 center），`computer_act` 仍报无元素列表。

**根因判断（标注：未完全验证）**：元素列表绑定在服务端工具实例/连接状态上，
裸 HTTP MCP 客户端可能没带对状态句柄；dsh 原生 MCP 客户端维持这套状态。
→ 结论：**可靠的做法是用 `computer_state` 读出 center 坐标，再用坐标点击。**
   如果走原生 `mcp__box__*` 仍失败，就固定用坐标，别在元素索引上反复试。

## 已知桌面元素（实测，1024x640 截屏坐标）

底部 dock：
- `[0]` Google Chrome → `(448, 608)`
- `[1]` Terminal → `(512, 608)`
- `[2]` Files → `(576, 608)`

窗口：Xfce4-panel 两条（顶部栏 + dock）、Xfdesktop 桌面。
点 dock 图标真的会开窗口（实测点了 Terminal 后出现 `user@main:~$` 终端窗口）。

## 工具用法

- `computer_state`：一次拿到 截图 + 窗口列表(pid/window_id) + 可访问性元素索引。
  想只看某类元素可传 `query`，只看某进程传 `pid` / `window_id`。
- `computer_act`：支持 `click/double_click/right_click/triple_click/type/type_from_file/
  key/hotkey/scroll/drag/launch_app/wait/locate`，也支持 `actions:[...]` 一次连做几步
  （仅限"开菜单再选菜单项"这类已经能确定的短序列）。
  `locate` 可按可访问性名称或屏幕文字找元素，返回层级与坐标、不点击。
- `screenshot`：**只读**看桌面。复查优先用 `desk` 的 `snapshot`（文本、无图）或
  `region` 局部高清，别反复全屏截图浪费 token。
- `gui_plan`：桌面 App 的多步 GUI 流程一次写完并自动逐步校验，失败会返回
  `escalate {step, reason}`；处理完原因后**只重跑剩余步骤**。
  `ok:true` 表示每步都验证过，不要再补一遍检查（caveats 里的步骤除外）。
  以 `{app:...}` 开头且通过的计划可 `save:"name"` 存成 flow，`{{name}}` 做参数槽，
  之后用 `{flow:"name",params:{...}}` 重放；`{flows:true}` 查已有 flow。
- `script_run`：Node 24 ES module，`export function main(params)` 返回 JSON；
  适合循环、跨 App 取数、条件分支。模块间不保留状态。
- `desk`：单条 JSON 调用走可访问性树，`op` 可选
  `windows/snapshot/find/read/press/act/at/key/type/click/focus/close/launch/shot/screen`。

## 收尾

- 打开过的对话框要关掉。
- 结果要在 App 内或渲染里复核一遍；说了"稍后会变"就等待并复查。
- 测试留下的临时窗口、临时文件要清理（或明确告知用户未清理）。
