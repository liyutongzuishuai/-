#!/bin/sh
# 快节奏版（12 s / 8 硬切 / 88 枚音效）一键产出
# 用法：sh run-fast.sh            （全部）
#       sh run-fast.sh audio      （只合成配乐）
#       sh run-fast.sh render     （只渲染两版帧，可续渲）
#       sh run-fast.sh encode     （编码 + 封面）
#       sh run-fast.sh verify     （版面审计 + ffprobe）
set -e
cd "$(dirname "$0")"
TMP="../.tmp"                 # 临时文件只放工作区内，不写 /tmp

audio() {
  echo "== 密集音效配乐 =="
  python3 audio/make-fast-score.py
  ffprobe -v error -show_entries format=duration -of default=nw=1 audio/fast-mix.wav
}

render() {
  echo "== 渲染 16:9（360 帧）=="
  node render/capture.mjs --vw 1920 --vh 1080 --dpr 1 --fps 30 \
    --duration 12000 --workers 3 --out frames16x9 --resume
  echo "== 渲染 9:16（360 帧）=="
  node render/capture.mjs --vw 1080 --vh 1920 --dpr 1 --fps 30 \
    --duration 12000 --workers 3 --out frames9x16 --resume
}

encode() {
  echo "== 编码 =="
  sh render/encode-fast.sh 16x9
  sh render/encode-fast.sh 9x16
  echo "== 封面候选帧 =="
  mkdir -p "$TMP/faststill" output/cover
  node render/capture.mjs --stills 2400,5600,7200,10200 --vw 1920 --vh 1080 \
    --dpr 1 --out "$TMP/faststill" >/dev/null 2>&1 || true
  for t in 02400 05600 07200 10200; do
    [ -f "$TMP/faststill/still-$t.png" ] && \
      cp "$TMP/faststill/still-$t.png" "output/cover/fast-$t.png"
  done
}

verify() {
  echo "== 版面审计 16:9 / 9:16 =="
  node render/audit-fast.mjs --vw 1920 --vh 1080
  node render/audit-fast.mjs --vw 1080 --vh 1920
  echo "== 成片 =="
  for f in output/apple-film-fast-16x9.mp4 output/apple-film-fast-9x16.mp4; do
    ffprobe -v error -show_entries format=duration:stream=codec_name,width,height,r_frame_rate \
      -of default=nw=1 "$f"
  done
}

case "${1:-all}" in
  audio) audio ;;
  render) render ;;
  encode) encode ;;
  verify) verify ;;
  all) audio; render; encode; verify ;;
  *) echo "unknown stage: $1"; exit 1 ;;
esac
echo "[done]"
