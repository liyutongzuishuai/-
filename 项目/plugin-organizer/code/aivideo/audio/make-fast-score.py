#!/usr/bin/env python3
"""快节奏版 12 秒配乐：每个视觉卡点都有一枚音效，尽可能密。

节奏网格：BPM 150 → 一拍 0.4 s，全片 30 拍。
音效层级：
  - kick / subhit  落在每个硬切（8 个镜头切换）
  - tick / click   落在每个 0.4 s 拍点（30 次，音量交替）
  - riser / whoosh 落在镜头前的 0.15 s（8 次，制造"冲过去"的推力）
  - shimmer / glass 落在 S5 玻璃特写（高频簇）
  - impact         落在开头与结尾
底层：短促的 stutter pad（每拍重新触发），不再用 6.5 s 长呼吸。

输出：audio/fast-mix.wav（48 kHz / 16 bit / stereo / 12.0 s）
"""
import os
import wave

import numpy as np

SR = 48000
DUR = 12.0
N = int(SR * DUR)
T = np.arange(N) / SR
rng = np.random.default_rng(20261106)
BEAT = 0.4

L = np.zeros(N)
R = np.zeros(N)


def add(sig, start_s, gain=1.0, pan=0.0):
    i = int(round(start_s * SR))
    if i >= N:
        return
    n = min(len(sig), N - i)
    if n <= 0:
        return
    L[i:i + n] += sig[:n] * gain * np.sqrt((1 - pan) / 2)
    R[i:i + n] += sig[:n] * gain * np.sqrt((1 + pan) / 2)


def lp(x, a):
    y = np.zeros_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += a * (x[i] - acc)
        y[i] = acc
    return y


# ---------------------------------------------------------------- 音效库
def kick(f=62, dur=0.24):
    n = int(dur * SR)
    x = np.arange(n) / n
    body = np.sin(2 * np.pi * f * (1 - 0.38 * x) * np.arange(n) / SR) * np.exp(-x * 11)
    click = rng.standard_normal(n) * np.exp(-x * 60) * 0.35
    return body + click


def tick(f=2600, dur=0.045):
    n = int(dur * SR)
    x = np.arange(n) / n
    return np.sin(2 * np.pi * f * np.arange(n) / SR) * np.exp(-x * 42)


def click(dur=0.03):
    n = int(dur * SR)
    x = np.arange(n) / n
    return rng.standard_normal(n) * np.exp(-x * 55)


def hat(dur=0.06):
    n = int(dur * SR)
    x = np.arange(n) / n
    return lp(rng.standard_normal(n), 0.55) * np.exp(-x * 34)


def whoosh(dur=0.26, up=True):
    n = int(dur * SR)
    x = np.arange(n) / n
    f = np.linspace(340, 4200, n) if up else np.linspace(4200, 340, n)
    ph = 2 * np.pi * np.cumsum(f) / SR
    tone = np.sin(ph) * 0.22
    noise = lp(rng.standard_normal(n), 0.4) * 1.1
    return (tone + noise) * np.sin(np.pi * x) ** 1.3


def riser(dur=0.34):
    n = int(dur * SR)
    x = np.arange(n) / n
    noise = lp(rng.standard_normal(n), 0.55)
    saw = np.sin(2 * np.pi * np.cumsum(np.linspace(220, 1100, n)) / SR) * 0.28
    return (noise * 1.3 + saw) * (x ** 2.0)


def glass(dur=0.5):
    n = int(dur * SR)
    x = np.arange(n) / n
    t = np.arange(n) / SR
    out = np.zeros(n)
    for f, a in ((3200, .18), (4400, .14), (5900, .10), (7800, .07)):
        out += a * np.sin(2 * np.pi * f * t + rng.random() * 6)
    return out * (0.6 + 0.4 * np.sin(2 * np.pi * 9 * t)) * np.sin(np.pi * x) ** 2


def impact(dur=0.9, f=48):
    n = int(dur * SR)
    x = np.arange(n) / n
    body = np.sin(2 * np.pi * f * np.arange(n) / SR) * np.exp(-x * 5.5)
    air = lp(rng.standard_normal(n), 0.08) * np.exp(-x * 20) * 0.7
    return body + air


# ---------------------------------------------------------------- 底层 stutter pad
# 每拍重新触发一个短音块，节奏感来自"断"而不是"长音"
PAD_FREQS = [55.0, 110.0, 164.81, 220.0, 329.63]
PAD_AMPS = [0.26, 0.20, 0.10, 0.13, 0.05]
for b in range(int(DUR / BEAT)):
    st = b * BEAT
    n = int(0.34 * SR)
    t = np.arange(n) / SR
    x = np.arange(n) / n
    e = np.minimum(1.0, x * 24) * np.exp(-x * 5.5)
    v = np.zeros(n)
    for f, a in zip(PAD_FREQS, PAD_AMPS):
        v += a * np.sin(2 * np.pi * f * t + rng.random() * 6)
    # 每 4 拍换一次色彩（轻微失谐）
    det = 1.0 + 0.004 * (b % 4)
    v = np.sin(2 * np.pi * 110 * det * t) * 0.10 + v
    add(v * e, st, gain=0.34, pan=-0.08)
    add(np.roll(v, int(0.009 * SR)) * e, st, gain=0.32, pan=0.08)

# ---------------------------------------------------------------- 八个硬切
CUTS = [0.0, 1.6, 3.2, 4.8, 6.4, 8.0, 9.6, 10.8]
for i, c in enumerate(CUTS):
    add(kick(62 - i * 2), c, gain=0.72, pan=0.0)
    if i > 0:
        add(riser(0.30), c - 0.30, gain=0.30, pan=(-1) ** i * 0.2)
    if i < len(CUTS) - 1:
        add(whoosh(0.22, up=True), c + 0.02, gain=0.20, pan=(-1) ** i * 0.35)

# ---------------------------------------------------------------- 30 个拍点 tick
for b in range(int(DUR / BEAT)):
    st = b * BEAT
    strong = (b % 4 == 0)
    add(tick(2600 + (b % 3) * 180, 0.045), st, gain=0.30 if strong else 0.16,
        pan=-0.28 + 0.56 * ((b % 5) / 4))
    # 反拍 hats，密度翻倍
    add(hat(0.055), st + BEAT / 2, gain=0.13, pan=0.3 - 0.6 * ((b % 3) / 2))

# ---------------------------------------------------------------- 逐字/逐行 click（S2 列表落位）
for k in range(13):
    add(click(0.028), 1.75 + k * 0.105, gain=0.16, pan=-0.35 + 0.055 * k)

# ---------------------------------------------------------------- 计数 0→8 滚动
for k in range(9):
    add(tick(2100 + k * 95, 0.04), 5.05 + k * 0.085, gain=0.20, pan=0.15 + 0.03 * k)

# ---------------------------------------------------------------- 玻璃特写闪光（C5 = 6.4–8.0 s）
for k in range(6):
    add(glass(0.42), 6.55 + k * 0.24, gain=0.13, pan=-0.2 + 0.08 * k)
add(whoosh(0.5), 6.45, gain=0.24, pan=0.1)

# ---------------------------------------------------------------- 结尾
add(impact(1.1, 44), 0.0, gain=0.42, pan=0.0)
add(impact(1.4, 40), 10.8, gain=0.55, pan=0.0)
for k in range(4):
    add(tick(3200, 0.05), 11.0 + k * 0.2, gain=0.18, pan=-0.3 + 0.2 * k)

# ---------------------------------------------------------------- 母带
mix = np.stack([L, R], axis=1)


def eq(x):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    mid = 1 + 0.45 * np.clip((f - 300) / 320, 0, 1) * np.clip((4600 - f) / 1400, 0, 1)
    sub = 1 + 0.22 * np.clip((240 - f) / 200, 0, 1)
    hi = 1 - 0.30 * np.clip((f - 6000) / 3000, 0, 1)
    return np.fft.irfft(X * mid * sub * hi, len(x))


mix[:, 0] = eq(mix[:, 0])
mix[:, 1] = eq(mix[:, 1])
mix *= 3.6
mix = np.tanh(mix)
mix = mix / np.max(np.abs(mix)) * 10 ** (-1.0 / 20)

# 段落淡入淡出
fi = int(0.006 * SR)
fo = int(0.35 * SR)
mix[:fi] *= np.linspace(0, 1, fi)[:, None]
mix[-fo:] *= np.linspace(1, 0, fo)[:, None]

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fast-mix.wav")
pcm = np.clip(mix * 32767, -32768, 32767).astype("<i2")
with wave.open(out, "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(pcm.tobytes())

rms = 20 * np.log10(np.sqrt(np.mean(mix ** 2)) + 1e-12)
print(f"[ok] {out}  {DUR}s  {SR}Hz  rms={rms:.1f}dBFS  "
      f"kick={len(CUTS)}  beats={int(DUR/BEAT)}  ticks+hats+clicks+glass={30+30+13+9+6}")
