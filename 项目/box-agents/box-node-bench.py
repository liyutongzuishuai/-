#!/usr/bin/env python3
"""Benchmark the Simular box 'node': host, egress, latency, bandwidth, MCP RTT.

Usage: BOX_TOKEN=... python3 box-node-bench.py [--quick]
"""
import importlib.util
import json
import os
import statistics
import sys
import time

spec = importlib.util.spec_from_file_location("probe", os.path.join(os.path.dirname(__file__), "box-mcp-probe.py"))
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)

QUICK = "--quick" in sys.argv


def timed_call(name, args, rid):
    t0 = time.perf_counter()
    status, ctype, body = probe.post({
        "jsonrpc": "2.0", "id": rid, "method": "tools/call",
        "params": {"name": name, "arguments": args},
    })
    wall = (time.perf_counter() - t0) * 1000
    items = probe.parse(body, ctype)
    text = ""
    is_err = False
    for it in items:
        if not isinstance(it, dict):
            continue
        res = it.get("result") or {}
        is_err = is_err or bool(res.get("isError"))
        for c in res.get("content", []):
            if isinstance(c, dict) and c.get("type") == "text":
                text += c.get("text", "") + "\n"
    return {"wall_ms": wall, "status": status, "text": text.strip(), "isError": is_err}


def main():
    # handshake
    h = timed_call("shell", {"command": "true"}, 1)
    print("## MCP handshake / first call")
    print("  http=%s wall=%.1f ms isError=%s" % (h["status"], h["wall_ms"], h["isError"]))
    print()

    commands = [
        ("## HOST", """echo '--- os/kernel ---'; uname -sr; . /etc/os-release 2>/dev/null; echo "$PRETTY_NAME"; echo '--- cpu ---'; echo "cores=$(nproc)"; grep -m1 'model name' /proc/cpuinfo | sed 's/^.*: //'; grep -m1 'cpu MHz' /proc/cpuinfo | sed 's/^.*: //'; echo '--- load/uptime ---'; cat /proc/loadavg; uptime -p 2>/dev/null; echo '--- memory (kB) ---'; grep -E 'MemTotal|MemAvailable|SwapTotal|SwapFree' /proc/meminfo; echo '--- disk ---'; df -h / /workspace 2>/dev/null | sed 's/  */ /g'; echo '--- virt ---'; (systemd-detect-virt 2>/dev/null || echo unknown); echo '--- limits ---'; ulimit -n; echo '--- tools ---'; for t in curl ping dig traceroute mtr python3 node; do printf '%s=%s ' "$t" "$(command -v $t 2>/dev/null || echo no)"; done; echo"""),
        ("## EGRESS / IDENTITY", """echo '--- cloudflare trace ---'; curl -sS -m 15 https://www.cloudflare.com/cdn-cgi/trace 2>&1 | head -30; echo '--- ipinfo ---'; curl -sS -m 15 https://ipinfo.io/json 2>&1 | head -c 900; echo; echo '--- route/mtu ---'; ip route get 1.1.1.1 2>/dev/null; ip -br link 2>/dev/null | head -10; echo '--- ipv6 ---'; curl -sS -m 8 -6 https://api64.ipify.org 2>&1 | head -c 100; echo"""),
        ("## LATENCY / LOSS", """for target in 1.1.1.1 8.8.8.8 223.5.5.5; do echo "--- ping $target ---"; if command -v ping >/dev/null 2>&1; then ping -c 8 -q -W 2 "$target" 2>&1 | tail -5; else echo 'ping unavailable'; fi; done"""),
        ("## HTTP TIMING", """for u in https://www.cloudflare.com https://www.google.com https://github.com https://www.baidu.com; do printf '%-32s ' "$u"; curl -sS -o /dev/null -m 20 -w 'dns=%{time_namelookup}s tcp=%{time_connect}s tls=%{time_appconnect}s ttfb=%{time_starttransfer}s total=%{time_total}s code=%{http_code} bytes=%{size_download}\\n' "$u" 2>&1 || echo FAILED; done"""),
        ("## DNS", """for h in cloudflare.com google.com github.com baidu.com; do printf '%-20s ' "$h"; /usr/bin/time -f '%e s' getent ahosts "$h" >/dev/null 2>/tmp/dnst; cat /tmp/dnst; done"""),
    ]
    if not QUICK:
        commands.append(("## BANDWIDTH (5 MB sample)", """curl -sS -o /dev/null -m 90 -w 'downloaded=%{size_download} bytes in %{time_total}s  speed=%{speed_download} B/s  connect=%{time_connect}s  ttfb=%{time_starttransfer}s\\n' 'https://speed.cloudflare.com/__down?bytes=5000000' 2>&1"""))

    rid = 10
    for title, cmd in commands:
        rid += 1
        r = timed_call("shell", {"command": cmd}, rid)
        print(title)
        print("  [shell wall %.0f ms, http %s, isError=%s]" % (r["wall_ms"], r["status"], r["isError"]))
        for line in r["text"].splitlines():
            print("  " + line)
        print()

    # MCP RTT samples (lightweight command, isolate transport overhead)
    samples = []
    for i in range(8):
        rid += 1
        r = timed_call("shell", {"command": "date +%s%N"}, rid)
        if not r["isError"]:
            samples.append(r["wall_ms"])
        time.sleep(0.15)
    if samples:
        print("## MCP ROUND-TRIP (tools/call shell 'date', n=%d)" % len(samples))
        print("  min=%.0f ms  median=%.0f ms  mean=%.0f ms  max=%.0f ms  stdev=%.0f ms" % (
            min(samples), statistics.median(samples), statistics.mean(samples),
            max(samples), statistics.pstdev(samples)))
        print("  samples: " + ", ".join("%.0f" % s for s in samples))
    print()

    # browser path
    rid += 1
    r = timed_call("browser_fetch", {"url": "https://example.com"}, rid)
    print("## BROWSER PATH")
    print("  wall=%.0f ms  http=%s  isError=%s" % (r["wall_ms"], r["status"], r["isError"]))
    print("  " + r["text"][:400].replace("\n", " | "))


if __name__ == "__main__":
    main()
