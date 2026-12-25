#!/bin/sh
# 主编码：rc_mode=off（禁用码率控制，避免长序列跳帧导致 P 帧引用缺失）
set -e
cd "$(dirname "$0")/.."
ffmpeg -y -hide_banner -nostdin \
  -framerate 30 -i render/frames/f%05d.png \
  -i render/mix.wav \
  -vf "subtitles=render/n.srt:force_style='FontName=Noto Sans CJK SC,FontSize=44,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=0,MarginV=52,Alignment=2'" \
  -c:v libopenh264 -profile:v high -coder cabac -rc_mode off -pix_fmt yuv420p -g 60 \
  -c:a aac -b:a 192k -ar 48000 -ac 2 \
  -t 145.1 \
  render/master.mp4
