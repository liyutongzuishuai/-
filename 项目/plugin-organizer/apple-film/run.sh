#!/bin/sh
# 一键产出成片：配乐 → 两版逐帧渲染 → 编码 → 封面 → 验证
# 用法：sh run.sh            （完整流程）
#       sh run.sh audio      （只合成配乐）
#       sh run.sh render     （只渲染两版帧，可续渲）
#       sh run.sh encode     （编码 + B 站封面）
#       sh run.sh verify     （只跑验证：毛玻璃断言 / 版面审计 / ffprobe）
set -e
cd "$(dirname "$0")"

STAGE="${1:-all}"
TMP="../.tmp"          # 临时文件一律放工作区内，不写 /tmp

audio() {
  echo "== 配乐 =="
  python3 audio/make-score.py
  ffprobe -v error -show_entries format=duration -of default=nw=1 audio/mix.wav
}

render() {
  echo "== 渲染 16:9 =="
  node render/capture.mjs --vw 1920 --vh 1080 --dpr 1 --fps 30 \
    --duration 26000 --workers 3 --out frames16x9 --resume
  echo "== 渲染 9:16 =="
  node render/capture.mjs --vw 1080 --vh 1920 --dpr 1 --fps 30 \
    --duration 26000 --workers 3 --out frames9x16 --resume
}

encode() {
  echo "== 编码 =="
  sh render/encode.sh 16x9
  sh render/encode.sh 9x16
  echo "== 逐帧封面候选 =="
  mkdir -p output/cover
  [ -f frames16x9/f00390.png ] && cp frames16x9/f00390.png output/cover/cover-16x9-s4.png
  [ -f frames16x9/f00538.png ] && cp frames16x9/f00538.png output/cover/cover-16x9-glass.png
  [ -f frames16x9/f00642.png ] && cp frames16x9/f00642.png output/cover/cover-16x9-title.png
  [ -f frames9x16/f00390.png ] && cp frames9x16/f00390.png output/cover/cover-9x16-s4.png
  [ -f frames9x16/f00538.png ] && cp frames9x16/f00538.png output/cover/cover-9x16-glass.png
  [ -f frames9x16/f00642.png ] && cp frames9x16/f00642.png output/cover/cover-9x16-title.png
  echo "== B 站封面 1146x717 =="
  mkdir -p "$TMP/cover"
  node render/capture.mjs --page cover.html --stills 0 \
    --vw 1146 --vh 717 --dpr 2 --out "$TMP/cover"
  python3 render/make-cover.py
}

verify() {
  echo "== 毛玻璃定量断言 =="
  python3 render/verify-glass.py 18100
  echo "== 版面审计 =="
  node render/audit-layout.mjs --vw 1920 --vh 1080
  node render/audit-layout.mjs --vw 1080 --vh 1920
  echo "== 成片 =="
  for f in output/apple-film-16x9.mp4 output/apple-film-9x16.mp4; do
    ffprobe -v error -show_entries format=duration:stream=width,height,codec_name \
      -of default=nw=1 "$f"
  done
}

case "$STAGE" in
  audio) audio ;;
  render) render ;;
  encode) encode ;;
  verify) verify ;;
  all) audio; render; encode; verify ;;
  *) echo "unknown stage: $STAGE"; exit 1 ;;
esac
echo "[done] $STAGE"
