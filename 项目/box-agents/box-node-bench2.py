#!/usr/bin/env python3
"""Round 2: TCP latency (no raw socket), DNS timing, egress ASN, HTTP jitter, CDP diagnosis."""
import importlib.util
import json
import os
import statistics
import sys
import time

spec = importlib.util.spec_from_file_location("probe", os.path.join(os.path.dirname(__file__), "box-mcp-probe.py"))
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)


def timed_call(name, args, rid):
    t0 = time.perf_counter()
    status, ctype, body = probe.post({
        "jsonrpc": "2.0", "id": rid, "method": "tools/call",
        "params": {"name": name, "arguments": args},
    })
    wall = (time.perf_counter() - t0) * 1000
    text = ""
    err = False
    for it in probe.parse(body, ctype):
        if not isinstance(it, dict):
            continue
        res = it.get("result") or {}
        err = err or bool(res.get("isError"))
        for c in res.get("content", []):
            if isinstance(c, dict) and c.get("type") == "text":
                text += c.get("text", "") + "\n"
    return wall, status, text.strip(), err


PY_TCP = r'''
import socket, time, statistics
targets = [("1.1.1.1",443), ("8.8.8.8",443), ("223.5.5.5",443), ("140.82.112.3",443), ("104.18.18.109",443)]
for host,port in targets:
    xs=[]
    for _ in range(6):
        t=time.perf_counter()
        try:
            s=socket.create_connection((host,port),3); s.close(); xs.append((time.perf_counter()-t)*1000)
        except Exception as e:
            xs.append(None)
    ok=[x for x in xs if x is not None]
    print("%-16s ok=%d/6  min=%s med=%s max=%s ms" % (
        host, len(ok),
        ("%.1f"%min(ok)) if ok else "-",
        ("%.1f"%statistics.median(ok)) if ok else "-",
        ("%.1f"%max(ok)) if ok else "-"))
'''

PY_DNS = r'''
import socket, time, statistics
for h in ["cloudflare.com","google.com","github.com","baidu.com","example.com"]:
    xs=[]
    for _ in range(4):
        t=time.perf_counter()
        try: socket.getaddrinfo(h,443)
        except Exception: pass
        xs.append((time.perf_counter()-t)*1000)
    print("%-18s min=%.1f med=%.1f max=%.1f ms" % (h,min(xs),statistics.median(xs),max(xs)))
print("resolvers:", open("/etc/resolv.conf").read().strip().replace("\n"," | "))
'''

PY_HTTP = r'''
import subprocess, re, statistics
urls=["https://www.cloudflare.com","https://www.google.com","https://github.com","https://www.baidu.com","https://example.com"]
pat=re.compile(r"dns=([\d.]+) tcp=([\d.]+) tls=([\d.]+) ttfb=([\d.]+) total=([\d.]+) code=(\d+)")
for u in urls:
    ttfb=[]; tot=[]; codes=[]
    for _ in range(3):
        p=subprocess.run(["curl","-sS","-o","/dev/null","-m","20","-w",
          "dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total} code=%{http_code}",u],
          capture_output=True,text=True)
        m=pat.search(p.stdout)
        if m: ttfb.append(float(m.group(4))*1000); tot.append(float(m.group(5))*1000); codes.append(m.group(6))
    print("%-30s ttfb med=%.0f ms  range=%.0f-%.0f  total med=%.0f ms  codes=%s" % (u, statistics.median(ttfb) if ttfb else -1, min(ttfb) if ttfb else -1, max(ttfb) if ttfb else -1, statistics.median(tot) if tot else -1, ",".join(codes)))
'''

EGRESS = r'''
echo "--- ipify v4 ---"; curl -sS -m 15 https://api.ipify.org; echo
echo "--- ifconfig.me ---"; curl -sS -m 15 https://ifconfig.me/all.json 2>/dev/null | head -c 800; echo
echo "--- ip-api ASN ---"; curl -sS -m 15 'http://ip-api.com/json/?fields=status,message,query,isp,org,as,continent,country,regionName,city,lat,lon,timezone,proxy,hosting,query' 2>/dev/null | head -c 900; echo
echo "--- cloudflare colo (repeat x3) ---"; for i in 1 2 3; do curl -sS -m 10 https://www.cloudflare.com/cdn-cgi/trace | grep -E '^(ip|colo|loc|warp|gateway)=' | tr '\n' ' '; echo; done
echo "--- proxy env ---"; env | grep -i proxy || echo "(none)"
echo "--- interfaces ---"; ip -br addr 2>/dev/null; echo "--- route ---"; ip route 2>/dev/null | head -10
'''

CDP = r'''
echo "--- cdp port ---"; curl -sS -m 5 http://127.0.0.1:9222/json/version 2>&1 | head -c 500; echo
echo "--- listening ---"; ss -ltnp 2>/dev/null | head -25
echo "--- chrome procs ---"; ps -eo pid,args | grep -i "[c]hrome" | head -20
echo "--- chrome cmdlines ---"; for p in $(pgrep -f "[c]hrome" | head -5); do echo "[$p]"; tr '\0' ' ' < /proc/$p/cmdline 2>/dev/null | cut -c1-400; echo; done
'''

BAND = r'''
for n in 1000000 5000000 10000000; do
  curl -sS -o /dev/null -m 90 -w "bytes=$n got=%{size_download} time=%{time_total}s speed=%{speed_download}B/s\n" "https://speed.cloudflare.com/__down?bytes=$n&seed=$RANDOM"
done
'''

CMDS = [
    ("## TCP CONNECT LATENCY (6 samples each)", "python3 - <<'PYEOF'\n%s\nPYEOF" % PY_TCP),
    ("## DNS RESOLUTION (4 samples each)", "python3 - <<'PYEOF'\n%s\nPYEOF" % PY_DNS),
    ("## HTTP TTFB JITTER (3 samples each)", "python3 - <<'PYEOF'\n%s\nPYEOF" % PY_HTTP),
    ("## EGRESS IDENTITY / ASN / PROXY", EGRESS),
    ("## BANDWIDTH (1/5/10 MB, cache-busted)", BAND),
    ("## CDP / BROWSER TOOLING DIAGNOSIS", CDP),
]

rid = 100
for title, cmd in CMDS:
    rid += 1
    wall, status, text, err = timed_call("shell", {"command": cmd}, rid)
    print(title)
    print("  [shell wall %.0f ms, http %s, isError=%s]" % (wall, status, err))
    for line in text.splitlines():
        print("  " + line)
    print()

# cold vs warm MCP
print("## MCP TRANSPORT (20 lightweight calls)")
xs = []
for i in range(20):
    rid += 1
    wall, status, text, err = timed_call("shell", {"command": "true"}, rid)
    if not err:
        xs.append(wall)
print("  n=%d min=%.0f med=%.0f mean=%.0f max=%.0f stdev=%.0f ms" % (
    len(xs), min(xs), statistics.median(xs), statistics.mean(xs), max(xs), statistics.pstdev(xs)))
print("  samples: " + ", ".join("%.0f" % s for s in xs))
