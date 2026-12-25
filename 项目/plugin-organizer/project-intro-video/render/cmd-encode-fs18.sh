#!/bin/sh
set -e
cd "$(dirname "$0")/.."
ffmpeg -y -hide_banner -nostdin -framerate 30 -start_number 0 -i render/frames/f%05d.png -i render/mix.wav -filter_complex "[0:v]subtitles=render/n.srt:force_style='FontName=Noto Sans CJK SC,FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=3,Outline=3,Shadow=0,MarginV=13,Alignment=2',scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p[v]" -map "[v]" -map 1:a -r 30 -c:v libopenh264 -profile:v high -coder cabac -b:v 10M -maxrate 12M -bufsize 24M -pix_fmt yuv420p -g 60 -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv -c:a aac -b:a 192k -ar 48000 -ac 2 render/raw18.mp4
