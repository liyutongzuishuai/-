# 专属常驻 Chrome（给我用的那个）

一个**独立窗口、独立 profile、永不自动关闭**的 Google Chrome。我通过 CDP（9222）
反复连上去操作，标签页、Cookie、登录态在多次对话之间一直保留。

## 为什么是这样

DSH 的 bash 跑在 `bwrap --unshare-pid --die-with-parent` 沙箱里：一条命令结束，
整个 PID 命名空间被连坐杀掉，所以「在命令里启动 Chrome」永远活不过那一条命令。
（上一版就是栽在这里，页面每次都变回 `about:blank`。）

解法是**把「启动」和「控制」拆开**：
- 启动只由 `serve` 负责，且必须跑成 **harness 受管后台作业**（作业不结束 → 沙箱不退出 → Chrome 活着）。
- 控制器 `chrome.mjs` 是**纯客户端，绝不启动浏览器**，只连 `127.0.0.1:9222` 发 CDP。
- 网络命名空间是共享的，所以其他命令照样连得上。

## 启动一次（之后就不用管了）

```
# 作为受管后台作业运行（run_in_background）
node chrome.mjs serve
```

或在桌面终端里手动跑（同样常驻，Ctrl-C 结束）：

```
./start.sh
```

`serve` 会一直前台保活；**只有 `stop` 或结束那个后台作业才会关闭浏览器**。
重启后想再来一次，同样跑 `node chrome.mjs serve` 即可 —— profile 里的 Cookie 都还在。

## 日常用法（每条都是独立命令，连上→执行→断开）

```
node chrome.mjs status              # 浏览器 + 所有标签（* = 当前目标）
node chrome.mjs new https://x.com   # 新开标签并设为目标
node chrome.mjs use 2              # 切目标（编号稳定；也可用 id 前缀 / URL 片段）
node chrome.mjs nav https://x.com  # 当前标签导航（受白名单约束）
node chrome.mjs eval '<JS>'        # 执行 JS，打印返回值（支持 Promise）
node chrome.mjs js script.js       # 执行本地 JS 文件
node chrome.mjs text               # 页面纯文本
node chrome.mjs html 'div.main'    # 某元素的 outerHTML
node chrome.mjs links              # 全部链接 [{text, href}]
node chrome.mjs click '#btn'      # 真实鼠标点击（自动滚到视口）
node chrome.mjs type '#q' 中文关键字   # 真实键盘输入（支持中文）
node chrome.mjs fill '#q' value    # 直接设值 + 触发 input/change
node chrome.mjs key Enter          # 按键（Enter/Tab/Escape/Backspace/方向键/Space）
node chrome.mjs scroll 600         # 滚轮
node chrome.mjs wait 'div.ready'   # 等元素出现（或 wait 1000 等毫秒）
node chrome.mjs shot out.png [--full]  # 截图
node chrome.mjs pdf out.pdf        # 导出 PDF
node chrome.mjs close [目标]       # 关标签（不是关浏览器）
node chrome.mjs stop               # ★唯一会关闭整个浏览器的命令
```

## 配置：`chrome.json`（唯一真源）

`port` / `bind` / `binary` / `profileDir` / `window` / `startupTabs` / `flags` /
`allowlist` / `policy` 全在这里。脚本零硬编码。

登录敏感站点时建议把 `allowlist.enabled` 改成 `true` 并填 `domains`，
`nav`/`goto` 就只会放行这些域名（解析后按 hostname 精确/子域匹配）。

对应文章里的安全建议：**别把这套东西挂到你日常主力浏览器上**。这里用的是独立
profile（`.chrome-agent/profile`），只在这个窗口里登录你愿意交给我的账号。
窗口左上角会显示独立的 profile 标识，和你主力 Chrome 完全隔离。

## 文件

| 文件 | 作用 |
|---|---|
| `chrome.json` | 配置（唯一真源） |
| `chrome.mjs` | 纯客户端控制器 + `serve` 启动入口（零依赖，Node ≥22） |
| `start.sh` | 桌面终端启动器 |
| `.chrome-agent/profile/` | 独立 profile（Cookie/登录态持久化，**别删**） |
| `.chrome-agent/chrome.log` | Chrome 日志 |
| `.chrome-agent/active-target` | 记住当前操作的是哪个标签 |

## 和 OpenCode Browse 的关系

Browse 是「扩展挂在你已登录的主力 Chrome 上 + MCP 中继（19988）」，省掉登录墙；
这里选的是文章结尾自己推荐的**独立 profile** 路线：不碰主力浏览器、不用装扩展、
不用配对，代价是需要在专用窗口里手动登录一次（之后 Cookie 一直留着）。
两者都解决了「登录墙」，取舍是「隔离性 / 侵入性」。
