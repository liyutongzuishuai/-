#!/usr/bin/env python3
"""Minimal MCP streamable-http probe for the Simular box plugin (no SDK needed).

Usage:
  BOX_TOKEN=... python3 box-mcp-probe.py            # initialize + tools/list
  BOX_TOKEN=... python3 box-mcp-probe.py --call <tool> '<json args>'
"""
import json
import os
import sys
import urllib.error
import urllib.request

URL = os.environ.get("BOX_MCP_URL", "https://mcp.box.simular.ai/mcp")
TOKEN = os.environ.get("BOX_TOKEN", "").strip()
if not TOKEN:
    sys.exit("BOX_TOKEN is missing")

_session_id = None


def post(payload):
    global _session_id
    data = json.dumps(payload).encode()
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "Authorization": "Bearer " + TOKEN,
    }
    if _session_id:
        headers["Mcp-Session-Id"] = _session_id
    req = urllib.request.Request(URL, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            sid = resp.headers.get("Mcp-Session-Id")
            if sid:
                _session_id = sid
            return resp.status, resp.headers.get("Content-Type", ""), resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as err:
        return err.code, err.headers.get("Content-Type", ""), err.read().decode("utf-8", "replace")
    except Exception as err:  # network / timeout
        return -1, "", repr(err)


def parse(body, ctype):
    if "text/event-stream" in ctype:
        lines = [ln[5:].strip() for ln in body.splitlines() if ln.startswith("data:")]
        body = "\n".join(lines)
    out = []
    for line in body.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            out.append(json.loads(line))
        except Exception:
            out.append({"raw": line[:500]})
    return out


SAVE_PREFIX = None


def show(label, status, ctype, body):
    print("--- %s ---" % label)
    print("HTTP %s | content-type: %s | session-id: %s" % (
        status, ctype or "(none)", "yes" if _session_id else "no"))
    for item in parse(body, ctype):
        if SAVE_PREFIX and isinstance(item, dict):
            result = item.get("result")
            content = result.get("content") if isinstance(result, dict) else None
            if isinstance(content, list):
                n = 0
                for block in content:
                    if isinstance(block, dict) and block.get("type") == "image":
                        n += 1
                        import base64
                        ext = (block.get("mimeType") or "image/webp").split("/")[-1].replace("jpeg", "jpg")
                        path = "%s-%s-%d.%s" % (SAVE_PREFIX, label.replace(" ", "_").replace(":", ""), n, ext)
                        with open(path, "wb") as f:
                            f.write(base64.b64decode(block["data"]))
                        print("[image saved: %s (%d bytes)]" % (path, len(base64.b64decode(block["data"]))))
                        block["data"] = "<saved to %s>" % path
        print(json.dumps(item, ensure_ascii=False)[:1000000])
    print()


def main():
    show("initialize", *post({
        "jsonrpc": "2.0", "id": 1, "method": "initialize",
        "params": {
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": {"name": "dsh-box-probe", "version": "1.0"},
        },
    }))

    post({"jsonrpc": "2.0", "method": "notifications/initialized"})

    status, ctype, body = post({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}})
    show("tools/list", status, ctype, body)
    tools = []
    for item in parse(body, ctype):
        if isinstance(item, dict) and isinstance(item.get("result"), dict):
            tools = item["result"].get("tools", [])
    if tools:
        print("=== %d tools ===" % len(tools))
        for tool in tools:
            print("  - %s : %s" % (tool.get("name"), (tool.get("description") or "").replace("\n", " ")[:160]))

    if "--save-images" in sys.argv:
        i = sys.argv.index("--save-images")
        SAVE_PREFIX = sys.argv[i + 1]

    if "--call" in sys.argv:
        i = sys.argv.index("--call")
        name = sys.argv[i + 1]
        raw = sys.argv[i + 2] if len(sys.argv) > i + 2 else "{}"
        args = json.loads(raw)
        status, ctype, body = post({
            "jsonrpc": "2.0", "id": 3, "method": "tools/call",
            "params": {"name": name, "arguments": args},
        })
        show("tools/call " + name, status, ctype, body)

    if "--chain" in sys.argv:
        i = sys.argv.index("--chain")
        raw = sys.argv[i + 1]
        steps = json.loads(raw)
        rid = 10
        for name, args in steps:
            rid += 1
            status, ctype, body = post({
                "jsonrpc": "2.0", "id": rid, "method": "tools/call",
                "params": {"name": name, "arguments": args},
            })
            show("tools/call " + name, status, ctype, body)


if __name__ == "__main__":
    main()
