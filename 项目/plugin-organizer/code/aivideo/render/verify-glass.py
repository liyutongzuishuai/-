#!/usr/bin/env python3
"""毛玻璃定量验证：证明 backdrop-filter 真的在合成，而不是"看起来像玻璃"。

做法：同一时刻渲染两遍 —— 一遍正常，一遍强制 backdrop-filter:none。
磨砂会把背后的光斑抹平，所以正常帧在卡片区域的局部梯度能量必须显著更低。
"""
import json
import os
import subprocess
import sys

from PIL import Image
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
T = int(sys.argv[1]) if len(sys.argv) > 1 else 17000
VW, VH = 1920, 1080


def grad_energy(path, box):
    im = Image.open(path).convert("L").crop(box)
    a = np.asarray(im, dtype=np.float64)
    gx = np.abs(np.diff(a, axis=1)).mean()
    gy = np.abs(np.diff(a, axis=0)).mean()
    return (gx + gy) / 2.0, float(a.std())


def main():
    on = os.path.join(HERE, "glass-on.png")
    off = os.path.join(HERE, "glass-off.png")

    # 正常帧沿用渲染器的单帧模式
    subprocess.run(
        ["node", os.path.join(ROOT, "render", "capture.mjs"),
         "--stills", str(T), "--vw", str(VW), "--vh", str(VH),
         "--dpr", "1", "--out", os.path.join(ROOT, "render")],
        check=True, cwd=ROOT,
    )
    src = os.path.join(ROOT, "render", f"still-{T:05d}.png")
    os.replace(src, on)

    # 关掉滤镜再渲一帧：临时改写 style.css 不优雅，改用注入脚本的独立入口
    inject = os.path.join(ROOT, ".nogfx.html")
    with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
        html = f.read()
    html = html.replace(
        "</head>",
        "<style>#panel,.glass,.sub,.pTag{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}</style></head>",
    )
    with open(inject, "w", encoding="utf-8") as f:
        f.write(html)
    try:
        subprocess.run(
            ["node", os.path.join(ROOT, "render", "capture.mjs"),
             "--stills", str(T), "--vw", str(VW), "--vh", str(VH),
             "--dpr", "1", "--out", os.path.join(ROOT, "render"), "--page", ".nogfx.html"],
            check=True, cwd=ROOT,
        )
    finally:
        try:
            os.remove(inject)
        except OSError:
            pass
    src2 = os.path.join(ROOT, "render", f"still-{T:05d}.png")
    os.replace(src2, off)

    # 卡片中心区域（避开边框与文字）
    box = (700, 520, 1220, 760)
    gon, son = grad_energy(on, box)
    goff, soff = grad_energy(off, box)

    ratio = gon / goff if goff else 1.0
    ok = ratio < 0.85
    print(json.dumps({
        "t_ms": T,
        "region": box,
        "grad_on": round(gon, 3),
        "grad_off": round(goff, 3),
        "std_on": round(son, 2),
        "std_off": round(soff, 2),
        "ratio": round(ratio, 3),
        "threshold": 0.85,
        "verdict": "PASS" if ok else "FAIL",
    }, ensure_ascii=False, indent=2))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
