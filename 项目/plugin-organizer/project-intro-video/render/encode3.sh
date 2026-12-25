#!/bin/sh
# 最终主编码：ASS 字幕（显式 PlayRes）+ rc_mode=off；faststart 由后续重封装完成
set -e
cd "$(dirname "$0")/.."
ffmpeg -y -hide_banner -nostdin \
  -framerate 30 -i render/frames/f%05d.png \
  -i render/mix.wav \
  -vf "subtitles=render/n.ass" \
  -c:v libopenh264 -profile:v high -coder cabac -rc_mode off -pix_fmt yuv420p -g 60 \
  -c:a aac -b:a 192k -ar 48000 -ac 2 \
  -t 145.1 \
  render/master2.mp4
