# AGENTS.md — 浏览器工具（`browser_*`）

> 叠加在根目录 `../AGENTS.md` 之上。所有网页点击/输入/登录/填表前必读。

## 环境

- Chrome 157，`--remote-debugging-port=9222 --remote-debugging-address=127.0.0.1`，
  profile 在 `/home/user/.config/cocoonbox-chrome`，带 `--force-renderer-accessibility`、
  `--restore-last-session`、`--start-maximized`。
- CDP 端点：`http://127.0.0.1:9222/json/version` / `/json/list`。
- `browser_*` 系列由 CDP 驱动，与 GUI 层的 `screenshot` / `computer_act` 是两套不同通道。
- 实测 `Cookies` 20 KB / `Login Data` 40 KB 时仍可能**没有任何登录态**；不要凭文件大小判断已登录。

## 强制规则 1：一律带 `tab:"active"`

不传 `tab` 时，`browser_navigate` 会创建"本次会话自己的 Chrome 窗口"，会话结束即关闭，
随后 `browser_fill` / `browser_read` 会报：

```
you have no Chrome window open: open one with browser_navigate;
each session has its own window, which closes when the session ends
```

迷惑点：同样的无 tab 调用下 `browser_snapshot` 却**能**返回页面元素。别被它骗了，
这不代表窗口还在。

正确做法（实测全通）：

```
browser_tabs      {}                        # 先列用户已开的窗口，确认 id
browser_navigate  { tab:"active", url:... } # 复用前窗
browser_snapshot  { tab:"active" }
browser_fill      { tab:"active", fields:[{ref:"e1",text:"..."}] }
browser_read      { tab:"active" }
browser_click     { tab:"active", ref:"e5" }
```

`browser_fetch` 只读、不需要 tab，适合快速取网页文本。

## 强制规则 2：Chrome 刚启动时先重试

现象：`browser_fetch` 首次调用失败、耗时 ~54.7 s，报
`get http://127.0.0.1:9222/json/version: error sending request`。
但同一时刻 `shell` 里 curl 该端口是通的（返回 Chrome/157 版本 JSON）。

根因：Chrome 进程刚被点开，CDP 尚未就绪，且工具内部超时很长。
做法：`box_ensure` 或点开 Chrome 后，先做一次轻量 `shell` 探测
`curl -sS -m 5 http://127.0.0.1:9222/json/version`，成功后再走 `browser_*`；
失败就等几秒重试，不要当成永久故障、也不要立刻重启 Chrome。

## 强制规则 3：refs 来自最近一次 snapshot

- `browser_click` / `browser_fill` / `browser_type` 的 `ref=eN` 只在**最近一次快照**内有效。
- `browser_navigate`、`browser_click`（打开新页面）、`browser_fill` 之后 refs 会失效 → 重新 snapshot。
- 复选/单选可用 `browser_fill` 传 option 的 label 或 value，`browser_click` 也可直接点 ref。

## 强制规则 4：焦点不稳定

`browser_click` 返回里可能带：

```
Another agent (box) also drives this box's desktop:
the keyboard focus and the front window may change between your calls.
```

因此：连续输入/点击之间不要假设焦点没变；关键步骤后 `browser_snapshot` 复查；
必要时用 `foreground: true` 或 `desk` 的 `focus` 把窗口拉回来。

## 注册 / 填表类任务的安全流程

1. 打开目标页 → snapshot 拿到所有字段与 ref → 记录字段含义。
2. **先问用户**：要填什么值、是否授权提交。绝不自行编造姓名/邮箱/手机号/密码。
3. 填表（不提交）→ snapshot 或截图 → 把结果给用户确认。
4. 得到明确授权后才点提交；提交后再截图/读回页面确认结果。
5. 遇到 2FA / 短信 / 邮箱验证码 / captcha / 同意条款 / 付款：
   交 `view_url` 给用户，等"好了"再继续。
6. 若用户已在 Chrome 登录：通过 `browser_tabs` + 页面内容确认登录态，别只看 Cookies 大小。

## 常见陷阱速查

| 现象 | 处理 |
|---|---|
| `no Chrome window open` | 加 `tab:"active"`，并先 `browser_tabs` 确认窗口存在 |
| `browser_fetch` 55s 超时 | CDP 未就绪，探测 9222 后重试 |
| `browser_snapshot` 正常但 `fill/read` 失败 | 同窗口状态问题，加 tab，别被 snapshot 误导 |
| ref 失效 / 点错元素 | 重新 snapshot 取新 ref |
| `browser_read` 只给可见文本，看不到 input 的 value | 用 `browser_snapshot`，value 会显示在 ref 后面 |
