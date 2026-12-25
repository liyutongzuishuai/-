#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ytm-tester — Cloudflare 优选 IP 的 YouTube Music / Gemini 双通筛选器。

单文件、纯 Python 标准库。流程：
  1. 首次运行提示粘贴订阅链接，从订阅里解析 VLESS UUID 并缓存（不在源码里写死 UUID）；
  2. 直连（忽略环境代理）从 jsDelivr 镜像下载候选 IP，按 Cloudflare 网段过滤；
     下载失败或过滤后为 0 时，用已知可用 IP 的 /24 同网段邻居兜底；
  3. 先自检 2 个已知可用 IP 的隧道，两个都不通则立刻报错退出；
  4. 对每个候选 IP 过 VLESS-WS-TLS 隧道访问 YouTube Music 和 Gemini 首页，
     只看页面文字：出现“该地区不支持”类文字=不可用，出现登录/发送类文字=可用，
     HTTP 状态码不参与判定；
  5. 只输出 YTM + Gemini 都通过的 IP，按延迟排序，每行 IP:443#备注，可直接粘贴。
"""
from __future__ import annotations

import argparse
import base64
import ctypes
import ipaddress
import json
import os
import random
import re
import socket
import ssl
import struct
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

# ---------------- 基本配置 ----------------
HOST = os.environ.get("YTM_HOST", "shy-water-2e98.pages.dev")
PORT = 443
PROCESS_NAME = "ytm-tester"
DEFAULT_JOBS = 4 if ("termux" in os.environ.get("PREFIX", "").lower()
                     or "termux" in os.environ.get("HOME", "").lower()) else 8

# 已知可用 IP（用于开跑自检、以及下载失败时同网段邻居兜底的种子）
KNOWN_GOOD = [
    "104.18.54.229",
    "104.19.199.77",
    "172.67.114.201",
    "104.18.62.73",
    "104.18.60.47",
]

# Cloudflare 官方 IPv4 网段，用于过滤下载到的候选 IP
CF_RANGES = [
    "173.245.48.0/20",
    "103.21.244.0/22",
    "103.22.200.0/22",
    "103.31.4.0/22",
    "141.101.64.0/18",
    "108.162.192.0/18",
    "190.93.240.0/20",
    "188.114.96.0/20",
    "197.234.240.0/22",
    "198.41.128.0/17",
    "162.158.0.0/15",
    "104.16.0.0/13",
    "104.24.0.0/14",
    "172.64.0.0/13",
    "131.0.72.0/22",
]
CF_NETS = [ipaddress.ip_network(x) for x in CF_RANGES]

# 候选 IP 列表（jsDelivr 镜像，直连下载，不走代理）
CANDIDATE_URLS = [
    "https://cdn.jsdelivr.net/gh/susu972866749/cf-ip@main/ip.txt",
    "https://fastly.jsdelivr.net/gh/susu972866749/cf-ip@main/ip.txt",
    "https://testingcf.jsdelivr.net/gh/susu972866749/cf-ip@main/ip.txt",
    "https://cdn.jsdelivr.net/gh/anglesgirl/cf-preferred-ips@main/cf-ips.txt",
    "https://fastly.jsdelivr.net/gh/anglesgirl/cf-preferred-ips@main/cf-ips.txt",
    "https://cdn.jsdelivr.net/gh/svip-s/cloudflare_ip@main/full_ips.txt",
    "https://fastly.jsdelivr.net/gh/svip-s/cloudflare_ip@main/full_ips.txt",
]

UUID_CACHE = os.path.join(os.path.expanduser("~"), ".cache", "ytm-tester", "uuid.json")

# 只按页面文字判定：这些出现即“地区不支持”
BLOCK_MARKERS = [
    "该地区不支持",
    "地区不支持",
    "不支持你所在的地区",
    "不支持你所在地区",
    "不支持当前地区",
    "在你所在区域无法使用",
    "在你所在的国家或地区不可用",
    "目前不支持你所在的地区",
    "not available in your area",
    "not available in your country",
    "not available in your region",
    "isn't available in your country",
    "is not available in your country",
    "isn't available in your region",
    "is not available in your region",
    "isn't currently supported in your country",
    "is not currently supported in your country",
    "not currently supported in your country",
    "not supported in your country",
    "unsupported country",
    "unsupported region",
]
# 只按页面文字判定：出现登录 / 发送类文本即“可用”
USABLE_MARKERS = [
    "登录",
    "登入",
    "sign in",
    "signin",
    "发送",
    "send message",
    "ask gemini",
    "send",
]


# ---------------- 进程名 ----------------
def set_process_name(name: str = PROCESS_NAME) -> None:
    """把进程名改成 ytm-tester（Karing 直连分流按进程名匹配时会用到）。"""
    try:
        libc = ctypes.CDLL(None)
        libc.prctl(15, ctypes.c_char_p(name.encode()), 0, 0, 0)  # PR_SET_NAME
    except Exception:
        pass
    try:
        with open("/proc/self/comm", "w") as f:
            f.write(name)
    except Exception:
        pass


# ---------------- 直连 HTTP 下载（忽略环境代理） ----------------
def direct_get(url: str, timeout: float = 20.0, max_bytes: int = 2_000_000) -> bytes:
    """用空 ProxyHandler 直连下载；不走 VPN/系统代理。"""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (ytm-tester)"})
    with opener.open(req, timeout=timeout) as r:
        return r.read(max_bytes)


def fetch_subscription_head(url: str, timeout: float = 60.0) -> bytes:
    """边下边找，订阅很大也只读到第一个 uuid 就停（直连，忽略环境代理）。"""
    last = None
    for attempt in range(3):
        try:
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            req = urllib.request.Request(url, headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                              "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            })
            r = opener.open(req, timeout=20)
            buf = b""
            t0 = time.time()
            while time.time() - t0 < timeout:
                c = r.read(4096)
                if not c:
                    break
                buf += c
                if b"uuid" in buf.lower() or b"vless://" in buf.lower():
                    break
            try:
                r.close()
            except Exception:
                pass
            if buf:
                return buf
        except Exception as e:
            last = e
            time.sleep(1)
    raise last if last else IOError("empty subscription")


def extract_uuid(text: str):
    """从订阅内容里找 UUID（sing-box json / clash yaml / vless 链接都行）。"""
    try:
        raw = text
        if "uuid" not in raw.lower() and "vless://" not in raw.lower():
            # 可能是 base64 的 vless:// 链接列表
            padded = raw.strip()
            padded += "=" * (-len(padded) % 4)
            try:
                dec = base64.b64decode(padded, validate=False).decode("utf-8", "ignore")
                if "vless://" in dec or "uuid" in dec.lower():
                    raw = dec
            except Exception:
                pass
        patterns = [
            r'"uuid"\s*:\s*"([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})"',
            r"\buuid\s*:\s*['\"]?([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})",
            r"vless://([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})@",
            r"([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})",
        ]
        for pat in patterns:
            vals = re.findall(pat, raw)
            if vals:
                # 出现最多的那个就是订阅的主 UUID
                return max(set(vals), key=vals.count).lower()
    except Exception:
        pass
    return None


def load_uuid(sub_url: str | None = None, cli_uuid: str | None = None) -> str:
    """首次粘贴订阅链接 -> 解析 UUID -> 缓存；以后直接读缓存。"""
    if cli_uuid:
        uuid_val = cli_uuid.strip()
        _save_uuid(uuid_val)
        return uuid_val

    try:
        if os.path.exists(UUID_CACHE):
            with open(UUID_CACHE, "r", encoding="utf-8") as f:
                j = json.load(f)
            if j.get("uuid"):
                print("[uuid] 使用已缓存 UUID（%s...）" % j["uuid"][-4:])
                return j["uuid"]
    except Exception:
        pass

    if not sub_url:
        try:
            sub_url = input("首次使用：请粘贴订阅链接（sing-box/clash/vless 均可）: ").strip()
        except EOFError:
            sub_url = ""
    if not sub_url:
        raise SystemExit("[uuid] 没有订阅链接，也没有缓存 UUID；请重跑并粘贴订阅链接。")

    print("[uuid] 直连下载订阅并解析 UUID...")
    try:
        if sub_url.startswith("vless://"):
            raw = sub_url
        else:
            raw = fetch_subscription_head(sub_url, timeout=60).decode("utf-8", "ignore")
        uuid_val = extract_uuid(raw)
    except Exception as e:
        raise SystemExit("[uuid] 订阅下载/解析失败: %s" % e)
    if not uuid_val:
        raise SystemExit("[uuid] 订阅里没有找到 UUID，检查链接是否正确。")
    _save_uuid(uuid_val)
    print("[uuid] 已解析并缓存 UUID: %s..." % uuid_val[-4:])
    return uuid_val


def _save_uuid(uuid_val: str) -> None:
    try:
        os.makedirs(os.path.dirname(UUID_CACHE), exist_ok=True)
        with open(UUID_CACHE, "w", encoding="utf-8") as f:
            json.dump({"uuid": uuid_val}, f)
        try:
            os.chmod(UUID_CACHE, 0o600)
        except Exception:
            pass
    except Exception:
        pass


# ---------------- WebSocket + VLESS 隧道（纯标准库） ----------------
class WS:
    """极简 WebSocket 客户端：只用于 VLESS 的二进制帧转发。"""

    def __init__(self, sock, buf: bytes = b""):
        self.sock = sock
        self.buf = bytearray(buf)

    def _read_exact(self, n: int) -> bytes:
        while len(self.buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise EOFError("ws closed")
            self.buf.extend(chunk)
        out = bytes(self.buf[:n])
        del self.buf[:n]
        return out

    def _send_frame(self, opcode: int, data: bytes) -> None:
        mask = os.urandom(4)
        ln = len(data)
        if ln < 126:
            hdr = struct.pack("!BB", 0x80 | opcode, 0x80 | ln)
        elif ln < 65536:
            hdr = struct.pack("!BBH", 0x80 | opcode, 0x80 | 126, ln)
        else:
            hdr = struct.pack("!BBQ", 0x80 | opcode, 0x80 | 127, ln)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        self.sock.sendall(hdr + mask + masked)

    def send(self, data: bytes) -> None:
        self._send_frame(0x2, data)

    def recv(self) -> bytes:
        payload = bytearray()
        while True:
            b0, b1 = self._read_exact(2)
            fin, op = b0 & 0x80, b0 & 0x0F
            ln = b1 & 0x7F
            if ln == 126:
                ln = struct.unpack("!H", self._read_exact(2))[0]
            elif ln == 127:
                ln = struct.unpack("!Q", self._read_exact(8))[0]
            if b1 & 0x80:
                self._read_exact(4)  # masked (server 一般不戴)
            data = self._read_exact(ln) if ln else b""
            if op == 0x8:
                raise EOFError("ws close frame")
            if op == 0x9:
                self._send_frame(0xA, data)
                continue
            if op == 0xA:
                continue
            payload.extend(data)
            if fin:
                return bytes(payload)


class VLESSStream:
    """解掉 VLESS 响应头（2 字节：version + addon_len）后的字节流。"""

    def __init__(self, ws: WS):
        self.ws = ws
        self._pending = b""
        self._hdr_done = False

    def send(self, data: bytes) -> None:
        self.ws.send(data)

    def recv(self) -> bytes:
        while True:
            data = self.ws.recv()
            if self._hdr_done:
                return data
            self._pending += data
            if len(self._pending) >= 2:
                addon_len = self._pending[1]
                need = 2 + addon_len
                while len(self._pending) < need:
                    self._pending += self.ws.recv()
                self._pending = self._pending[need:]
                self._hdr_done = True
                if self._pending:
                    out, self._pending = self._pending, b""
                    return out


def _ws_connect(ip: str, timeout: float = 8.0) -> WS:
    """TCP -> TLS(SNI=HOST) -> WebSocket Upgrade。"""
    raw = socket.create_connection((ip, PORT), timeout=timeout)
    raw.settimeout(timeout)
    ctx = ssl.create_default_context()
    tls = ctx.wrap_socket(raw, server_hostname=HOST)
    tls.settimeout(timeout)
    key = base64.b64encode(os.urandom(16)).decode()
    req = (
        f"GET / HTTP/1.1\r\nHost: {HOST}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
        f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
    )
    tls.sendall(req.encode())
    buf = b""
    while b"\r\n\r\n" not in buf:
        c = tls.recv(4096)
        if not c:
            raise IOError("ws handshake closed")
        buf += c
    head, rest = buf.split(b"\r\n\r\n", 1)
    if b" 101 " not in head.split(b"\r\n", 1)[0]:
        raise IOError("ws handshake: " + head[:160].decode(errors="ignore"))
    return WS(tls, rest)


def vless_open(ip: str, target_host: str, target_port: int = 443,
               timeout: float = 10.0, uuid_val: str = "") -> VLESSStream:
    """建立 VLESS-WS-TLS 隧道并发送 VLESS 请求头。"""
    ws = _ws_connect(ip, timeout=timeout)
    u = uuid_val.replace("-", "")
    if len(u) != 32:
        raise ValueError("bad uuid")
    uid = bytes.fromhex(u)
    th = target_host.encode()
    hdr = (bytes([0]) + uid + bytes([0, 1]) + struct.pack("!H", target_port)
           + bytes([2, len(th)]) + th)
    ws.send(hdr)
    return VLESSStream(ws)


def _tls_over_vless(stream: VLESSStream, host: str):
    """在 VLESS 字节流上做 TLS（MemoryBIO），返回 ssl 对象和 flush 函数。"""
    in_bio, out_bio = ssl.MemoryBIO(), ssl.MemoryBIO()
    ctx = ssl.create_default_context()
    obj = ctx.wrap_bio(in_bio, out_bio, server_hostname=host)

    def flush():
        while True:
            try:
                d = out_bio.read()
            except ssl.SSLWantReadError:
                break
            if not d:
                break
            stream.send(d)

    while True:
        try:
            obj.do_handshake()
            flush()
            break
        except ssl.SSLWantReadError:
            flush()
            in_bio.write(stream.recv())
    return obj, in_bio, out_bio, flush


def https_via(ip: str, host: str, path: str = "/", timeout: float = 20.0,
              uuid_val: str = "", max_bytes: int = 1_200_000) -> bytes:
    """经 ip 的 VLESS-WS-TLS 隧道向 https://host/path 发 GET，返回原始响应字节。"""
    start = time.monotonic()
    deadline = start + timeout
    stream = vless_open(ip, host, 443, timeout=min(8.0, timeout), uuid_val=uuid_val)
    obj, in_bio, out_bio, flush = _tls_over_vless(stream, host)

    req = (
        f"GET {path} HTTP/1.1\r\nHost: {host}\r\n"
        f"User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        f"(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36\r\n"
        f"Accept-Language: zh-CN,zh;q=0.9,en;q=0.8\r\n"
        f"Accept: text/html,application/xhtml+xml,application/json,*/*\r\n"
        f"Connection: close\r\n\r\n"
    ).encode()
    try:
        obj.write(req)
        flush()
    except Exception:
        pass

    data = b""
    while len(data) < max_bytes and time.monotonic() < deadline:
        try:
            chunk = obj.read(65536)
            if not chunk:
                break
            data += chunk
        except ssl.SSLWantReadError:
            try:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    break
                stream.ws.sock.settimeout(remaining)
                in_bio.write(stream.recv())
            except Exception:
                break
        except Exception:
            break
    try:
        stream.ws.sock.close()
    except Exception:
        pass
    return data


def http_quick_check(ip: str, uuid_val: str, timeout: float = 8.0) -> bool:
    """自检用：经 VLESS 隧道对 www.gstatic.com/generate_204 发 HTTP 请求，看有没有响应。"""
    try:
        stream = vless_open(ip, "www.gstatic.com", 80, timeout=min(5.0, timeout), uuid_val=uuid_val)
        stream.send(b"GET /generate_204 HTTP/1.1\r\nHost: www.gstatic.com\r\nConnection: close\r\n\r\n")
        buf = b""
        end = time.monotonic() + timeout
        stream.ws.sock.settimeout(timeout)
        while time.monotonic() < end and b"\r\n" not in buf[:200]:
            chunk = stream.recv()
            if not chunk:
                break
            buf += chunk
            if len(buf) > 4096:
                break
        try:
            stream.ws.sock.close()
        except Exception:
            pass
        return b"HTTP/" in buf[:200]
    except Exception:
        return False


# ---------------- 页面文字判定 ----------------
def classify_text(text: str):
    """只看页面文字。返回 (可用?, 原因)。HTTP 状态码完全不参与。"""
    low = text.lower()
    for m in BLOCK_MARKERS:
        if m.lower() in low:
            return False, "blocked:" + m
    for m in USABLE_MARKERS:
        if m.lower() in low:
            return True, "usable:" + m
    return False, "unknown"


def probe_ip(ip: str, uuid_val: str, timeout: float = 20.0) -> dict:
    """测一个 IP 的 YouTube Music + Gemini。只看页面文字，返回结果 dict。"""
    t0 = time.monotonic()
    res = {"ip": ip}
    try:
        ytm = https_via(ip, "music.youtube.com", "/?hl=zh-CN", timeout=timeout, uuid_val=uuid_val)
        ok, why = classify_text(ytm.decode("utf-8", "ignore"))
        res["ytm_ok"] = ok
        res["ytm_why"] = why
    except Exception as e:
        res["ytm_ok"] = False
        res["ytm_why"] = "error:" + str(e)[:80]
    if res.get("ytm_ok"):
        try:
            gem = https_via(ip, "gemini.google.com", "/app?hl=zh-CN", timeout=timeout, uuid_val=uuid_val)
            ok, why = classify_text(gem.decode("utf-8", "ignore"))
            res["gemini_ok"] = ok
            res["gemini_why"] = why
        except Exception as e:
            res["gemini_ok"] = False
            res["gemini_why"] = "error:" + str(e)[:80]
    else:
        res["gemini_ok"] = False
        res["gemini_why"] = "skip(ytm fail)"
    res["ms"] = int((time.monotonic() - t0) * 1000)
    res["ok"] = bool(res.get("ytm_ok") and res.get("gemini_ok"))
    return res


# ---------------- 候选 IP：下载 + CF 网段过滤 + 邻居兜底 ----------------
def is_cf_ip(ip: str) -> bool:
    try:
        a = ipaddress.ip_address(ip)
        return any(a in n for n in CF_NETS)
    except Exception:
        return False


def parse_ip_lines(text: str):
    """从候选列表文本里抽 IPv4（支持 ip、ip:port#备注）。"""
    out = []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        m = re.search(r"(?<![0-9.])((?:\d{1,3}\.){3}\d{1,3})(?::(\d{1,5}))?", line)
        if not m:
            continue
        ip = m.group(1)
        port = m.group(2)
        if port and port != "443":
            continue
        try:
            ipaddress.ip_address(ip)
        except Exception:
            continue
        out.append(ip)
    return list(dict.fromkeys(out))


def neighbor_fallback(limit: int):
    """已知可用 IP 同网段(/24)邻居兜底。"""
    out = list(KNOWN_GOOD)
    pool = []
    for seed in KNOWN_GOOD:
        base = seed.rsplit(".", 1)[0]
        for i in range(1, 255):
            ip = f"{base}.{i}"
            if ip not in out:
                pool.append(ip)
    random.shuffle(pool)
    out += pool[: max(0, limit - len(out))]
    return out[:limit]


def get_candidates(limit: int, extra_urls=None, ips_file=None):
    if ips_file:
        try:
            text = open(ips_file, "r", encoding="utf-8", errors="ignore").read()
            all_ips = parse_ip_lines(text)
            kept = [x for x in all_ips if is_cf_ip(x)]
            print(f"[候选] 文件 {ips_file}: {len(all_ips)} 个，CF 网段内 {len(kept)} 个")
            if kept:
                return kept[:limit]
        except Exception as e:
            print(f"[候选] 读 {ips_file} 失败: {e}")

    urls = list(extra_urls or []) + list(CANDIDATE_URLS)
    seen = []
    for url in urls:
        try:
            raw = direct_get(url, timeout=20)
            txt = raw.decode("utf-8", "ignore")
            ips = parse_ip_lines(txt)
            kept = [x for x in ips if is_cf_ip(x)]
            print(f"[候选] 直连下载 {url}: 原始 {len(ips)}，CF网段内 {len(kept)}")
            for x in kept:
                if x not in seen:
                    seen.append(x)
        except Exception as e:
            print(f"[候选] 直连下载失败 {url}: {type(e).__name__}: {str(e)[:80]}")

    if not seen:
        print("[候选] 下载失败或 CF 网段过滤后为 0，启用已知可用 IP 同网段邻居兜底")
        seen = neighbor_fallback(limit)
    print(f"[候选] 候选 IP 数：{len(seen)}")
    return seen[:limit]


# ---------------- 主流程 ----------------
def selftest(uuid_val: str):
    """开跑先自检 2 个已知可用 IP；都失败立刻停，不要白测 200 个。"""
    ips = ["104.18.54.229", "104.18.62.73"]
    print(f"[自检] 先用 2 个已知可用 IP 检查隧道: {ips}")
    ok = []
    for ip in ips:
        for _ in range(2):
            if http_quick_check(ip, uuid_val, timeout=8):
                ok.append(ip)
                break
    if not ok:
        print("[自检失败] 2 个已知可用 IP 都不通：停止测试（先检查订阅 UUID / 主机 / 网络）。")
        raise SystemExit(2)
    print(f"[自检] 通过: {ok}")
    return ok


def main(argv=None):
    set_process_name()
    ap = argparse.ArgumentParser(description="CF 优选 IP：YouTube Music + Gemini 双通筛选器 (ytm-tester)")
    ap.add_argument("--sub", help="订阅链接（首次粘贴，解析 UUID 并缓存）")
    ap.add_argument("--uuid", help="直接给 UUID（可选；优先于缓存）")
    ap.add_argument("--ips", help="候选 IP 列表文件，每行 IP 或 IP:443#备注")
    ap.add_argument("--from-url", action="append", default=[], help="候选列表 URL（可多次；默认用内置 jsDelivr 镜像）")
    ap.add_argument("--jobs", type=int, default=DEFAULT_JOBS, help="并发数（默认 8；Termux 自动 4）")
    ap.add_argument("--limit", type=int, default=200, help="最多测多少个候选 IP（默认 200）")
    ap.add_argument("--timeout", type=float, default=20.0, help="单个页面请求超时秒（默认 20）")
    ap.add_argument("--out", default="results.json", help="详细结果 json 路径")
    ap.add_argument("--no-selftest", action="store_true", help="跳过开跑自检（不推荐）")
    args = ap.parse_args(argv)

    uuid_val = load_uuid(args.sub, args.uuid)
    if not args.no_selftest:
        selftest(uuid_val)

    candidates = get_candidates(args.limit, args.from_url, args.ips)
    print(f"[测试] 开始测 {len(candidates)} 个候选，并发 {args.jobs} ...")
    results = []
    with ThreadPoolExecutor(max_workers=max(1, args.jobs)) as ex:
        futs = {ex.submit(probe_ip, ip, uuid_val, args.timeout): ip for ip in candidates}
        for f in as_completed(futs):
            try:
                r = f.result()
            except Exception as e:
                r = {"ip": futs[f], "ok": False, "ms": 0, "ytm_why": repr(e), "gemini_why": ""}
            results.append(r)
            if r.get("ok"):
                print(f"[✓] {r['ip']}  {r['ms']}ms  {r.get('ytm_why','')} / {r.get('gemini_why','')}", flush=True)
            else:
                print(f"[ ] {r['ip']}  {r['ms']}ms  ytm={r.get('ytm_why','')} gem={r.get('gemini_why','')}", flush=True)

    good = [r for r in results if r.get("ok")]
    good.sort(key=lambda x: x.get("ms", 999999))

    print("\n=== YTM + Gemini 双通 IP（按延迟排序，直接粘贴） ===")
    for r in good:
        print(f"{r['ip']}:443#YTM-Gemini-{r['ms']}ms")
    print(f"=== 共 {len(good)} 个 / 已测 {len(candidates)} 个候选 ===")

    try:
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(results, f, ensure_ascii=False, indent=1)
    except Exception as e:
        print(f"[warn] 写 {args.out} 失败: {e}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
