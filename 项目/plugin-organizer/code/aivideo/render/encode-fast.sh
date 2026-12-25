#!/bin/sh
# 快节奏版编码。用法：sh render/encode-fast.sh 16x9 | 9x16
set -e
cd "$(dirname "$0")/.."

VARIANT="${1:-16x9}"
case "$VARIANT" in
  16x9) IN=frames16x9; W=1920; H=1080 ;;
  9x16) IN=frames9x16; W=1080; H=1920 ;;
  *) echo "unknown variant: $VARIANT"; exit 1 ;;
esac

test -f audio/fast-mix.wav || { echo "missing audio/fast-mix.wav"; exit 1; }
test -d "$IN" || { echo "missing $IN"; exit 1; }
mkdir -p output

ffmpeg -y -hide_banner -nostdin \
  -framerate 30 -start_number 0 -i "$IN/f%05d.png" \
  -i audio/fast-mix.wav \
  -filter_complex "[0:v]scale=${W}:${H}:flags=lanczos,scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p[v]" \
  -map "[v]" -map 1:a -r 30 -t 12.0 \
  -c:v libopenh264 -profile:v high -coder cabac \
  -rc_mode bitrate -b:v 12M -maxrate 16M -bufsize 20M \
  -pix_fmt yuv420p -g 30 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -c:a aac -b:a 192k -ar 48000 -ac 2 \
  -movflags +faststart \
  "output/apple-film-fast-${VARIANT}.mp4"

echo "[ok] output/apple-film-fast-${VARIANT}.mp4"
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate \
  -of default=nw=1 "output/apple-film-fast-${VARIANT}.mp4"
