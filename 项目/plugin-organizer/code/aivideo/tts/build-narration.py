#!/usr/bin/env python3
"""Offline narration build.

piper (local onnx + bundled espeak-ng data) -> uniform peak gain -> silence trim
-> 22050 Hz mono s16 WAV -> meta.json measured back with ffprobe/ffmpeg.
"""
import json, os, re, subprocess, sys, time, wave
import numpy as np

ROOT = "/home/lancetfish/Documents/deepseek-harness/default-workspace/plugin-organizer/project-intro-video"
PY = os.path.join(ROOT, "tts/venv/bin/python")
MODEL = os.path.join(ROOT, "tts/models/zh_CN-huayan-medium.onnx")
TMP = os.path.join(ROOT, "tts/tmp")
OUT = os.path.join(ROOT, "audio/narration")
SR = 22050
LENGTH_SCALE = 0.95
TARGET_PEAK_DB = -3.0
LEAD_S = 0.12
TAIL_S = 0.25
FRAME = 0.010
THRESH_DB_BELOW_PEAK = 40.0
CJK = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff]")

OFFLINE = {
    "offline_verified": True,
    "offline_note": ("unshare -Urn test: net namespace differed (host net:[4026531833] -> isolated net:[4026532759]); TCP and UDP to 8.8.8.8:53 both failed with ENETUNREACH, yet piper synthesised a valid 12.098 s / 22050 Hz mono WAV inside that namespace in 3.45 s. Model weights are the local 63 MB .onnx; G2P uses piper-bundled espeak-ng-data (20 MB under venv/.../piper/espeak-ng-data, voice cmn). Nothing is downloaded at synthesis time."),
}


def synth(sid, text):
    txt = os.path.join(TMP, sid + ".txt")
    raw = os.path.join(TMP, "raw_" + sid + ".wav")
    with open(txt, "w", encoding="utf-8") as f:
        f.write(text)
    t0 = time.time()
    subprocess.run([PY, "-m", "piper", "-m", MODEL, "-i", txt, "-f", raw,
                    "--length-scale", str(LENGTH_SCALE)], check=True, capture_output=True)
    return time.time() - t0


def load(path):
    with wave.open(path, "rb") as w:
        assert w.getframerate() == SR and w.getnchannels() == 1
        return np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float64) / 32768.0


def write(path, a):
    pcm = np.clip(np.round(a * 32767.0), -32768, 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def voice_span(a):
    fl = int(SR * FRAME); nf = len(a) // fl
    db = 20.0 * np.log10(np.sqrt((a[:nf * fl].reshape(nf, fl) ** 2).mean(axis=1)) + 1e-12)
    idx = np.where(db > db.max() - THRESH_DB_BELOW_PEAK)[0]
    return max(0, idx[0] - 1) * fl, min(len(a), (idx[-1] + 2) * fl)


def measure(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                          "-of", "csv=p=0", path], capture_output=True, text=True).stdout
    dur = round(float(out.strip()), 3)
    v = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "volumedetect",
                        "-f", "null", "-"], capture_output=True, text=True).stderr
    pk = float(re.search(r"max_volume:\s*(-?[\d.]+) dB", v).group(1))
    rms = float(re.search(r"mean_volume:\s*(-?[\d.]+) dB", v).group(1))
    return dur, pk, rms


def main():
    with open(os.path.join(TMP, "narration.json"), encoding="utf-8") as f:
        segs = json.load(f)
    os.makedirs(OUT, exist_ok=True)
    t_all = time.time()
    per_seg, raws, t_synth = {}, {}, 0.0
    for sid, text in segs:
        w = synth(sid, text)
        per_seg[sid] = round(w, 2); t_synth += w
        raws[sid] = load(os.path.join(TMP, "raw_" + sid + ".wav"))
        print(f"[synth] {sid} {w:.2f}s chars={len(text)}", flush=True)

    peak_all = max(np.abs(a).max() for a in raws.values())
    gain = (10.0 ** (TARGET_PEAK_DB / 20.0)) / peak_all
    print(f"[gain] piper peak={20*np.log10(peak_all):.2f} dBFS gain={gain:.4f} ({20*np.log10(gain):.2f} dB)")

    entries = []
    for sid, text in segs:
        a = raws[sid]
        first, last = voice_span(a)
        out = np.concatenate([np.zeros(int(round(SR * LEAD_S))), a[first:last] * gain,
                              np.zeros(int(round(SR * TAIL_S)))])
        path = os.path.join(OUT, sid + ".wav")
        write(path, out)
        dur, pk, rms = measure(path)
        entries.append({"id": sid, "file": f"audio/narration/{sid}.wav", "duration": dur,
                        "peak_db": pk, "rms_db": rms, "chars": len(CJK.findall(text))})
        print(f"[out] {sid} dur={dur:.3f}s peak={pk} rms={rms} chars={entries[-1]['chars']}", flush=True)

    total_chars = sum(e["chars"] for e in entries)
    total_duration = round(sum(e["duration"] for e in entries), 3)
    meta = {
        "model": "zh_CN-huayan-medium",
        "piper_version": "1.8.0",
        "sample_rate": SR,
        "length_scale": LENGTH_SCALE,
        "channels": 1,
        "sample_format": "pcm_s16le",
        "peak_target_dbfs": TARGET_PEAK_DB,
        "silence": {"lead_s": LEAD_S, "tail_s": TAIL_S},
        "segments": entries,
        "total_duration": total_duration,
        "total_chars": total_chars,
        "seconds_per_char": round(total_duration / total_chars, 3),
        "total_wall_seconds": round(time.time() - t_all, 1),
        "synthesis_wall_seconds": round(t_synth, 1),
        "per_segment_wall_seconds": per_seg,
        "reproducibility_note": "piper VITS duration predictor is stochastic (noise_w_scale); "
                                "re-running shifts segment durations by up to ~0.4 s. "
                                "meta.json durations always come from the WAVs on disk.",
    }
    meta.update(OFFLINE)
    with open(os.path.join(ROOT, "audio/meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    print(f"[done] total={total_duration}s chars={total_chars} spc={meta['seconds_per_char']} "
          f"wall={meta['total_wall_seconds']}s")


if __name__ == "__main__":
    main()
