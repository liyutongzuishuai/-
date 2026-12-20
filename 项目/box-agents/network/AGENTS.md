# AGENTS.md — 网络、出口与性能

> 叠加在根目录 `../AGENTS.md` 之上。测速、查 IP、判断连通性、下载文件、评估"能不能访问某站"时必读。
> 全部数据实测于 **2026-11-10**，环境事实变化时请连同日期一起更新。

## 拓扑（最重要）

```
box 内进程
   │  HTTP_PROXY / HTTPS_PROXY = http://127.0.0.1:3128   ← 所有 curl / Chrome 走这里
   │  (另有 SOCKS 1080、VNC 5900、7443)
   ▼
本机代理 ── 隧道 ──▶ 136.71.23.57 (GCP us-central1, AS396982 Google LLC)
                      Cloudflare colo=ORD, loc=US
```

- 接口只有 `lo` 与 `cbonline`（`169.254.1.1/32`，link-local，NOARP），**没有公网网卡、没有默认路由**。
- `env` 里 `NO_PROXY=localhost,127.0.0.1,::1`、`NODE_USE_ENV_PROXY=1`。
- `ifconfig.me` 回显 `via: 1.1 google`、`forwarded: 136.71.23.57, 34.160.111.145`。

## 出口身份

| 项 | 值 |
|---|---|
| IP | `136.71.23.57`（连续 3 次一致） |
| 归属 | 美国 / Iowa / Council Bluffs |
| ASN | `AS396982 Google LLC`，org `Google Cloud (us-central1)` |
| ip-api | `proxy=false`, `hosting=true`, `mobile=false` |
| CF trace | `colo=ORD`, `loc=US`, `warp=off`, `gateway=off`, TLS 1.3, HTTP/2 |

适合：需要稳定美国出口身份的注册、浏览、抓取。
不适合：中国大陆业务（见下）。

## 实测性能

| 指标 | 结果 |
|---|---|
| 到代理 TCP（8 次） | 8/8 成功，中位 **0.17 ms**（min 0.02 / max 10.89） |
| 经代理 TTFB（8 次） | 中位 **70 ms**（55–199） |
| HTTP TTFB（每站 3 次） | example 59 / cloudflare 64 / google 82 / github 89 / **baidu 834 ms** |
| 下载 1 / 5 / 10 MB | 6.7 / 25.5 / **29.1 MB/s**（cache-busted） |
| DNS | `getaddrinfo` 中位 0.0–0.2 ms；resolv.conf 写 8.8.8.8/8.8.4.4，实际由 `127.0.0.53` 缓存 |
| 首次 TLS | 0.10–1.08 s（冷连接明显慢） |
| MCP `tools/call` 往返（20 次） | min 584 / 中位 **613** / mean 665 / max 1193 ms，stdev 148 |
| 首次冷调用 | **7203 ms** |

结论：海外 + 带宽优秀；**国内站点绕路约 10 倍**；MCP 稳态 ~610 ms、抖动小但有偶发 ~1.2 s 毛刺。

## 硬限制（别重复试错）

- ❌ 裸 TCP/UDP 直连：`socket.create_connection` 到 1.1.1.1 / 8.8.8.8 / 223.5.5.5 /
  140.82.112.3 / 104.18.18.109 的 443 全部 **0/6 成功**。
- ❌ `ping` 报 `missing cap_net_raw+p capability or setuid?`（无 raw socket 权限）。
- ❌ IPv6：`curl -6 https://api64.ipify.org` 连不上。
- ❌ 工具缺失：`dig`、`traceroute`、`mtr`、`/usr/bin/time` 都没有。
- ⚠️ `ipinfo.io/json` 返回 **429 Rate limit**（出口被限流）；查 IP 用
  `api.ipify.org`、`ifconfig.me/all.json`、`ip-api.com/json`、`cloudflare.com/cdn-cgi/trace`。
- ⚠️ DNS 0 ms 是**本机缓存**，不是到 8.8.8.8 的真实 RTT，别写进报告当外网延迟。
- ⚠️ 下载速度随样本变大而上升（1MB 6.7 → 10MB 29.1 MB/s），小样本受 TLS/首包影响，
  报带宽时要注明样本大小。

## 写测速脚本的模板（本机已验证可用）

```python
# 无 cap_net_raw，用 Python socket 测到"代理"的 TCP；用 curl -w 测真实 TTFB
import socket, time
# 直连外网会失败，只能测 127.0.0.1:3128
s = socket.create_connection(("127.0.0.1", 3128), 2)
```

```
curl -sS -o /dev/null -m 20 \
  -w 'dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total} speed=%{speed_download}\n' \
  https://example.com
```

`curl` 会自动读环境里的 `HTTPS_PROXY`，**不要加 `--noproxy '*'`**，否则直连必然失败。

## 判断"这个任务能不能在这台机器上做"

| 需求 | 判断 |
|---|---|
| 海外网站浏览 / 表单 / 注册 | ✅ 出口干净稳定 |
| 大文件下载 | ✅ ~29 MB/s |
| 国内站点低延迟 | ❌ 换节点 |
| ping / traceroute / 裸 TCP / UDP / 自定义端口 | ❌ 只能 HTTP(S)/WS 经代理 |
| IPv6 -only 服务 | ❌ |
| CPU/内存密集任务 | ❌ 2 vCPU / 3.79 GiB / 无 swap |

## 待办

- 镜像 `sbxdesk:v14` → 有 `v15` 可升级（`box_upgrade` 需 `confirm:true`，会重启但保留文件与登录态）。
  升级后本文件所有实测数据需重测。
