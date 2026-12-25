#!/bin/sh
# QA for the final mp4: probe, black scan, decode integrity, spot frames, levels
cd "$(dirname "$0")/.." || exit 1
OUT=output/project-intro.mp4
QA=render/qa-c
mkdir -p "$QA"

echo "===== 1. FFPROBE ====="
ffprobe -v error -show_entries stream=index,codec_name,profile,width,height,pix_fmt,r_frame_rate,avg_frame_rate,bit_rate,nb_frames,duration,sample_rate,channels,channel_layout -show_entries format=duration,size,bit_rate -of json "$OUT"

echo "===== 2. BLACK FRAME SCAN (1 fps, YAVG) ====="
ffmpeg -hide_banner -v error -i "$OUT" -vf "fps=1,signalstats,metadata=print:file=$QA/yavg.txt" -f null - 2>&1 | tail -3
grep -c "lavfi.signalstats.YAVG" "$QA/yavg.txt"
grep "lavfi.signalstats.YAVG" "$QA/yavg.txt" | sed 's/.*=//' | sort -n > "$QA/yavg.sorted.txt"
echo -n "seconds measured: "; wc -l < "$QA/yavg.sorted.txt"
echo -n "min: "; head -1 "$QA/yavg.sorted.txt"
MED=$(wc -l < "$QA/yavg.sorted.txt" | awk '{print int(($1+1)/2)}')
echo -n "median: "; sed -n "${MED}p" "$QA/yavg.sorted.txt"
echo -n "max: "; tail -1 "$QA/yavg.sorted.txt"
echo -n "seconds with YAVG < 8: "; awk '$1+0 < 8' "$QA/yavg.sorted.txt" | wc -l
awk '$1+0 < 8 {print "  DARK SEC: " $1}' "$QA/yavg.sorted.txt" | head -20

echo "===== 3. FULL DECODE INTEGRITY ====="
ffmpeg -v error -i "$OUT" -f null - 2> "$QA/decode-err.txt"
echo "decode stderr bytes: $(wc -c < "$QA/decode-err.txt")"
cat "$QA/decode-err.txt" | head -20
echo "decode exit: $?"

echo "===== 5. AUDIO LEVELS (whole + per narration window) ====="
echo -n "whole: "; ffmpeg -hide_banner -i "$OUT" -vn -af volumedetect -f null - 2>&1 | grep -E "mean_volume|max_volume" | sed 's/.*\] //' | tr '\n' ' '; echo
for w in "0.520 8.182 s01" "9.782 16.274 s02" "27.056 12.552 s03" "40.628 15.336 s04" "57.044 13.001 s05" "71.045 14.677 s06" "86.722 16.713 s07" "104.595 15.511 s08" "121.106 12.133 s09" "134.259 8.931 s10"; do
  set -- $w
  echo -n "$3 @$1s+$2s: "; ffmpeg -hide_banner -ss $1 -t $2 -i "$OUT" -vn -af volumedetect -f null - 2>&1 | grep -E "mean_volume|max_volume" | sed 's/.*\] //' | tr '\n' ' '; echo
done
echo -n "tail 143.2-145.0 (bg only): "; ffmpeg -hide_banner -ss 143.2 -t 1.8 -i "$OUT" -vn -af volumedetect -f null - 2>&1 | grep -E "mean_volume|max_volume" | sed 's/.*\] //' | tr '\n' ' '; echo
