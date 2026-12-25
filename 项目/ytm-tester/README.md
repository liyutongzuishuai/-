# ytm-tester — CF 优选 IP 的 YouTube Music / Gemini 双通筛选器

单文件 Python3，纯标准库，无第三方依赖。

## 文件

| 文件 | 说明 |
|---|---|
| `ytm-tester.py` | 主脚本（默认并发 8） |
| `ytm-tester-termux.py` | Termux 版：同一份代码，默认并发改为 4 |
| `实测输出.txt` | 本地实测的完整输出（30 个候选，筛出 2 个双通） |
| `实测结果.json` | 本地实测的详细 JSON 结果 |
| `实测输出-首跑订阅解析.txt` | 首次粘贴订阅链接 -> 解析并缓存 UUID 的实测输出 |
| `ytm-tester.original.py` | 重写前原脚本（留档） |

## 用法

```bash
# 首次：会提示“请粘贴订阅链接”，从订阅里解析 VLESS UUID 并缓存到 ~/.cache/ytm-tester/uuid.json
python3 ytm-tester.py

# 常用参数
python3 ytm-tester.py --limit 200 --jobs 8 --timeout 20 --out results.json
python3 ytm-tester.py --sub 'https://.../sub?token=...'   # 也可以直接 --sub 传订阅链接

# Termux（并发默认 4）
pkg install python
python3 ytm-tester-termux.py
```

## 行为要点

1. 候选 IP 用空 ProxyHandler 直连 jsDelivr 镜像下载（不走 VPN/环境代理），按 Cloudflare IPv4 网段过滤；
   下载失败或过滤后为 0 时，用 5 个已知可用 IP（`104.18.54.229` 等）的 /24 同网段邻居兜底。
2. 不内置 UUID：首次粘贴订阅链接 -> 解析并缓存（`~/.cache/ytm-tester/uuid.json`）。
3. 启动时 `prctl(PR_SET_NAME, "ytm-tester")`（并写 `/proc/self/comm`），进程名 `ytm-tester`，供 Karing 直连分流。
4. 开跑先用 2 个已知可用 IP 做隧道自检；两个都失败立刻 `[自检失败]` 退出，不白测 200 个。
5. 判定只看页面文字：命中“该地区不支持”类文字=不可用；命中登录/发送类文字=可用；HTTP 状态码不参与判定。
6. 只输出 YTM + Gemini 都通过的 IP，按延迟排序，每行 `IP:443#YTM-Gemini-<ms>ms`，可直接粘贴。
7. 本地实测（30 个候选，2 个双通）见 `实测输出.txt`。
