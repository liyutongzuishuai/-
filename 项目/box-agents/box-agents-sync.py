#!/usr/bin/env python3
"""Sync local box-agents/*.md into the box's /workspace via MCP write_file."""
import base64
import importlib.util
import json
import os
import sys

ROOT = "/home/lancetfish/Documents/deepseek-harness/default-workspace/box-agents"
spec = importlib.util.spec_from_file_location("probe", os.path.join(os.path.dirname(ROOT), "box-mcp-probe.py"))
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)


def call(name, args, rid):
    status, ctype, body = probe.post({
        "jsonrpc": "2.0", "id": rid, "method": "tools/call",
        "params": {"name": name, "arguments": args},
    })
    text, err = "", False
    for it in probe.parse(body, ctype):
        if isinstance(it, dict):
            r = it.get("result") or {}
            err = err or bool(r.get("isError"))
            for c in r.get("content", []):
                if isinstance(c, dict) and c.get("type") == "text":
                    text += c["text"] + "\n"
    return status, text.strip(), err


files = []
for dirpath, _, names in os.walk(ROOT):
    for n in names:
        if n == "AGENTS.md":
            rel = os.path.relpath(os.path.join(dirpath, n), ROOT)
            files.append(rel)
files.sort()

rid = 900
print("syncing %d files to box:/workspace/box-agents" % len(files))
for rel in files:
    local = os.path.join(ROOT, rel)
    content = open(local, encoding="utf-8").read()
    remote = "/workspace/box-agents/" + rel.replace(os.sep, "/")
    rid += 1
    status, text, err = call("write_file", {"path": remote, "content": content}, rid)
    print("  %-26s -> %-45s http=%s isError=%s  %s" % (rel, remote, status, err, text[:70]))
    if err:
        sys.exit("write failed: " + text)

# verify via read_file + list_dir
rid += 1
status, text, err = call("list_dir", {"path": "/workspace/box-agents"}, rid)
print("\nlist_dir isError=%s:\n%s" % (err, text))

# spot-check root file byte count via shell
rid += 1
status, text, err = call("shell", {"command": "find /workspace/box-agents -name AGENTS.md -type f -printf '%P %s bytes\\n' | sort; echo ---; head -3 /workspace/box-agents/AGENTS.md"}, rid)
print("\nshell verify (isError=%s):\n%s" % (err, text))
