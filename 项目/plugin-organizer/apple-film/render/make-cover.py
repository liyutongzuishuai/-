#!/usr/bin/env python3
"""把 cover.html 的 2× 渲染结果转成 B 站投稿用封面。

输入：工作区 .tmp/cover/still-00000.png（2292×1434，由
      `node render/capture.mjs --page cover.html --stills 0
        --vw 1146 --vh 717 --dpr 2 --out ../.tmp/cover` 生成）
输出：output/cover/bilibili-1146x717.png（投稿用）
      output/cover/bilibili-2292x1434@2x.png（留档）
      output/cover/bilibili-1146x645-preview-16x9.png（16:9 裁切预览）
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WORKSPACE = os.path.dirname(ROOT)
SRC = os.path.join(WORKSPACE, ".tmp", "cover", "still-00000.png")
OUT_DIR = os.path.join(ROOT, "output", "cover")

TARGET = (1146, 717)


def main():
    if not os.path.exists(SRC):
        raise SystemExit(f"missing {SRC} — 先跑 capture.mjs --page cover.html --stills 0")
    im = Image.open(SRC).convert("RGB")
    os.makedirs(OUT_DIR, exist_ok=True)

    # 2× 留档
    im.save(os.path.join(OUT_DIR, "bilibili-2292x1434@2x.png"), optimize=True)

    # 投稿尺寸：LANCZOS 下采样，保留字缘
    small = im.resize(TARGET, Image.LANCZOS)
    dst = os.path.join(OUT_DIR, "bilibili-1146x717.png")
    small.save(dst, optimize=True)

    # 预览裁切：模拟 B 站 16:9 显示（上下各裁 36px）
    crop = small.crop((0, 36, 1146, 717 - 36))
    crop.save(os.path.join(OUT_DIR, "bilibili-1146x645-preview-16x9.png"), optimize=True)

    for name in ("bilibili-1146x717.png", "bilibili-1146x645-preview-16x9.png"):
        p = os.path.join(OUT_DIR, name)
        print(f"[ok] {name}  {os.path.getsize(p)/1024:.0f} KB")


if __name__ == "__main__":
    main()
