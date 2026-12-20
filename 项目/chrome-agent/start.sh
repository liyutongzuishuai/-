#!/usr/bin/env bash
# 启动专属常驻 Chrome（读 chrome.json，由 chrome.mjs serve 执行）
# 用法：
#   ./start.sh            # 前台常驻（推荐在桌面终端跑，Ctrl-C 结束）
#   ./start.sh --detach   # nohup 后台（注意：在 DSH 的 bwrap 沙箱里会随命令结束被杀，
#                         #           沙箱内请改用「受管后台作业：node chrome.mjs serve」）
set -euo pipefail
cd "$(dirname "$0")"
if [[ "${1:-}" == "--detach" ]]; then
  nohup node chrome.mjs serve >> .chrome-agent/serve.log 2>&1 &
  echo "started pid=$!  log=.chrome-agent/serve.log"
else
  exec node chrome.mjs serve
fi
