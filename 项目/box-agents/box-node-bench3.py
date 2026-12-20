#!/usr/bin/env python3
"""Round 3: browser tool chain retry, proxy latency, CDP tab state."""
import importlib.util
import json
import os
import statistics
import sys
import time

spec = importlib.util.spec_from_file_location("probe", os.path.join(os.path.dirname(__file__), "box-mcp-probe.py"))
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)


def call(name, args, rid):
    t0 = time.perf_counter()
    status, ctype, body = probe.post({
        "jsonrpc": "2.0", "id": rid, "method": "tools/call",
        "params": {"name": name, "arguments": args},
    })
    wall = (time.perf_counter() - t0) * 1000
    text, err = "", False
    for it in probe.parse(body, ctype):
        if not isinstance(it, dict):
            continue
        res = it.get("result") or {}
        err = err or bool(res.get("isError"))
        for c in res.get("content", []):
            if isinstance(c, dict) and c.get("type") == "text":
                text += c.get("text", "") + "\n"
    return wall, status, text.strip(), err


PROXY_LAT = r'''
import socket, time, statistics, subprocess, re
print("--- TCP to local proxy 3128 ---")
xs=[]
for _ in range(8):
    t=time.perf_counter()
    try: s=socket.create_connection(("127.0.0.1",3128),2); s.close(); xs.append((time.perf_counter()-t)*1000)
    except Exception: xs.append(None)
ok=[x for x in xs if x is not None]
print("ok=%d/8 min=%.2f med=%.2f max=%.2f ms"%(len(ok),min(ok),statistics.median(ok),max(ok)))
print("--- CONNECT tunnel + TLS via proxy (curl, 8x) ---")
pat=re.compile(r"connect=([\d.]+) tls=([\d.]+) ttfb=([\d.]+) total=([\d.]+)")
conn=[];ttfb=[];tot=[]
for _ in range(8):
    p=subprocess.run(["curl","-sS","-o","/dev/null","-m","20","-w",
      "connect=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total}",
      "https://example.com"],capture_output=True,text=True)
    m=pat.search(p.stdout)
    if m: conn.append(float(m.group(1))*1000);ttfb.append(float(m.group(3))*1000);tot.append(float(m.group(4))*1000)
print("n=%d connect med=%.0f ms  ttfb med=%.0f ms (range %.0f-%.0f)  total med=%.0f ms" % (
    len(tot),statistics.median(conn),statistics.median(ttfb),min(ttfb),max(ttfb),statistics.median(tot)))
'''

CDP_STATE = r'''
echo "--- CDP tabs ---"; curl -sS -m 5 http://127.0.0.1:9222/json/list 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); [print(t.get('type'),'|',t.get('title','')[:60],'|',t.get('url','')[:100]) for t in d]" 2>&1 | head -30
echo "--- chrome profile cookies count ---"; find /home/user/.config/cocoonbox-chrome -maxdepth 2 -name "Cookies" -o -name "Login Data" 2>/dev/null | while read f; do echo "$f $(stat -c%s "$f" 2>/dev/null) bytes"; done
echo "--- proxy process ---"; ps -eo pid,args | grep -iE "[p]roxy|[3]128|[1]080|[g]ost|[s]quid|[m]ihomo|[c]lash" | head -15
'''

print("## PROXY / EGRESS LATENCY (the real path)")
rid = 300
w, s, t, e = call("shell", {"command": "python3 - <<'PYEOF'\n%s\nPYEOF" % PROXY_LAT}, rid)
print("  [wall %.0f ms, isError=%s]" % (w, e))
for line in t.splitlines():
    print("  " + line)
print()

print("## CDP / LOGIN STATE")
rid += 1
w, s, t, e = call("shell", {"command": CDP_STATE}, rid)
print("  [wall %.0f ms, isError=%s]" % (w, e))
for line in t.splitlines():
    print("  " + line)
print()

print("## BROWSER TOOL CHAIN (retry, same session)")
chain = [
    ("browser_tabs", {}),
    ("browser_fetch", {"url": "https://example.com"}),
    ("browser_navigate", {"url": "https://httpbin.org/forms/post"}),
    ("browser_snapshot", {}),
]
for name, args in chain:
    rid += 1
    w, s, t, e = call(name, args, rid)
    print("  %-20s wall=%6.0f ms  http=%s  isError=%s" % (name, w, s, e))
    for line in t.splitlines()[:14]:
        print("      " + line[:220])
    print()
