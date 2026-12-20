# DSH 会话导入记录 — 2026-10-04

## 结果

`/home/lancetfish/beifen/linux/deepseek/sessions` 里的 **160 条聊天记录**已全部导入到 DSH
（`~/.dsh/sessions/`），覆盖 **19 个工作目录**，共 **66,379 个事件**。

导入后对整个 DSH 会话根目录重新扫描并做完整迁移校验：**164/164 条日志（160 条新导入 + 4 条原有）
全部通过**，无结构错误。

## 导入内容分布

| 条数 | 原工作目录 |
|---|---|
| 69 | `/home/lancetfish` |
| 23 | `~/code/NiriMdSetting` |
| 13 | `~/code` |
| 10 | `~/code/androot` |
| 10 | `~/AndroidStudioProjects/MyApplication` |
| 4 | `~/.codex` |
| 4 | `~/code/cla` |
| 4 | `~/code/config/lancetfish-niri-fedora` |
| 4 | `~/.codeartsdoer` |
| 4 | `~/Documents` |
| 4 | `~/deepseek-harness/apps/cli/src` |
| 2 | `~/quick-settings-master` |
| 2 | `~/code/gitclone/MCD-PE` |
| 2 | `~/appimage/HMCL` |
| 1 | `~/code/aiworkspace` |
| 1 | `~/code/gitclone/freellmapi` |
| 1 | `~/code/gitclone/nirimod` |
| 1 | `~/code/web` |
| 1 | `~/qwen3.5-gguf` |

## 归档格式与迁移

归档里的日志是 **released v0**（`session.jsonl.zstd`，header `version: 0`），当前 DSH 写入
**v4**。DSH 自带 v0→v1→v2→v3→v4 的完整迁移链，读取历史日志时会自动迁移，所以导入时
**不需要预先转换格式**：DSH 打开某条会话时自己会迁移。

不过归档里有一部分日志的 payload 早于当前构建冻结的 v0 定义，直接读取会被拒绝。因此对
**写入 DSH 的副本**做了三类最小、不改变会话内容的规范化修复（归档原件一字未动）：

| 修复 | 影响会话数 | 说明 |
|---|---|---|
| `subagent/descriptor` 版本 2 → 3 | 40 行 | v3 与 v2 的字段集完全相同，纯版本号规范化 |
| `request/context.contextWindow` 由 `1e+25` 改为最大安全整数 | 6 行 | 原值是无效的哨兵值（本地 qwen3.5:0.8b provider），保留"无上限"语义 |
| 历史消息来源类型改名 | 13 处 | `agent-teams-command` → `user`；`instruction-hint` → `plugin`（消息正文不变，只改来源标注） |

除此之外，原始事件（消息、工具调用、时间戳、序号）全部原样保留。

## 列表标题

DSH 的会话列表只读"持久化 header + 投影缓存（`session_projcache`）"，不会为了列表去折叠冷日志。
导入的日志没有缓存记录，列表里会显示为"未命名"。因此为 **160 条会话补写了投影缓存记录**
（`title` + `sessionListMetadata`），每条记录的值都取自该日志在对应 seq 处的真实折叠结果：

- 143 条会话带 `session/title` 事件 → 列表直接显示原标题；
- 17 条归档本身没有 `session/title` 事件 → 仍显示"未命名"，打开一次后 DSH 会自动生成标题。

4 条原有会话的缓存记录未被覆盖。

## 需要你做的一步

会话数据已经就位，但**分组需要重启一次 DSH**（工作区注册表只在启动时扫描）。

- 只刷新浏览器页面：160 条会话会出现在侧边栏的「未分组」里，标题正常显示。
- 重启 `dsh web`：DSH 会为仍存在的 9 个工作目录自动建项目分组；另外 10 个目录已被删除
  （如 `~/code/NiriMdSetting`、`~/AndroidStudioProjects/MyApplication`），这些会话会留在
  「未分组」中——它们的会话内容完全可用，只是没有项目归组。

`workspace.json` 里的 `initialized` 已置为 `false`，下次启动时自动完成分组。

## 回滚

- 导入前快照：`/home/lancetfish/.dsh/import-backup-20261004-150343/`
  - `sessions-before.tar.gz`（导入前的 `~/.dsh/sessions`）
  - `workspace.json.before`（导入前的工作区注册表）
- 归档原件：`/home/lancetfish/beifen/linux/deepseek/sessions`（校验：160 个文件，0 个被修改）

## 本目录文件

| 文件 | 用途 |
|---|---|
| `import.mjs` | 导入器：读取归档 → 修复 → 迁移校验 → 写入 DSH |
| `verify.mjs` | 独立验收：只读 DSH 会话根目录，逐条按后端方式扫描帧并完整迁移 |
| `seed-titles.mjs` | 为导入会话补写投影缓存（标题 + 列表元数据） |
| `validate-cache.mjs` | 按 `session_projcache` 域 schema 校验缓存记录 |
| `import-report.json` | 160 条会话的逐条导入结果 |
| `seed-report.json` | 逐条缓存补写结果 |
| `verify-final.json` | 最终验收输出 |
| `workspace.json.before` | 导入前的工作区注册表 |
