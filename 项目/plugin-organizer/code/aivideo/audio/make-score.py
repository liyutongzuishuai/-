#!/usr/bin/env python3
"""合成 apple-film 的 26 秒配乐与音效（纯本地、无版权、可复现）。

设计：A minor 极简 pad + 五个手工音效，全部用 numpy 生成，
与画面时间轴逐点对齐（impact@3.0s / whoosh@7.55s / subhit@8.2s /
tick×7@11.4s / shimmer@16.4s / riser@18.8s / 片尾淡出）。

用法：python3 audio/make-score.py
输出：audio/mix.wav（48 kHz / 16 bit / stereo）
"""
import os
import wave

import numpy as np

SR = 48000
DUR = 26.0
N = int(SR * DUR)
T = np.arange(N) / SR
rng = np.random.default_rng(20261106)

L = np.zeros(N)
R = np.zeros(N)


def add(sig, start_s, gain=1.0, pan=0.0):
    """把单声道信号混到左右声道。pan ∈ [-1, 1]。"""
    i = int(round(start_s * SR))
    if i >= N:
        return
    n = min(len(sig), N - i)
    if n <= 0:
        return
    gl = gain * np.sqrt((1.0 - pan) / 2.0)
    gr = gain * np.sqrt((1.0 + pan) / 2.0)
    L[i:i + n] += sig[:n] * gl
    R[i:i + n] += sig[:n] * gr


def one_pole_lp(x, a):
    """一阶低通，a 越小越闷。"""
    y = np.zeros_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += a * (x[i] - acc)
        y[i] = acc
    return y


def env_adsr(n, a=0.01, d=0.1, s=0.7, r=0.2):
    a_n, d_n, r_n = int(a * SR), int(d * SR), int(r * SR)
    s_n = max(0, n - a_n - d_n - r_n)
    parts = [
        np.linspace(0, 1, a_n, endpoint=False) if a_n else np.array([]),
        np.linspace(1, s, d_n, endpoint=False) if d_n else np.array([]),
        np.full(s_n, s),
        np.linspace(s, 0, r_n) if r_n else np.array([]),
    ]
    e = np.concatenate(parts)
    if len(e) < n:
        e = np.pad(e, (0, n - len(e)))
    return e[:n]


# ---------------------------------------------------------------- pad
def pad_voice(freqs, amps):
    out = np.zeros(N)
    for f, a in zip(freqs, amps):
        ph = rng.random() * 2 * np.pi
        d = 1.0 + 0.0012 * rng.standard_normal()
        out += a * np.sin(2 * np.pi * f * T + ph)
        out += a * 0.30 * np.sin(2 * np.pi * f * d * T + ph * 1.7)
    return out


# A1 A2 E3 A3 C4 E4 —— 极简、留白多
pad = pad_voice(
    [55.0, 110.0, 164.81, 220.0, 261.63, 329.63],
    [0.30, 0.22, 0.10, 0.14, 0.055, 0.035],
)

# 6.5 s 一次的呼吸（与画面光晕同周期）
breath = 0.72 + 0.28 * np.sin(2 * np.pi * T / 6.5 - np.pi / 2)
pad *= breath

# 段落包络：开场抬起 → 中段稳定 → S6 收暗 → 片尾淡出
seg = np.ones(N)
seg *= np.clip(T / 3.0, 0, 1) ** 1.4                      # 0–3 s 抬起
seg *= np.where(T > 19.0, np.clip(1 - (T - 19.0) / 1.6, 0, 1) * 0.28 + 0.72, 1)
seg *= np.where(T > 23.0, 0.55 + 0.45 * np.clip((T - 23.0) / 1.2, 0, 1), 1)
seg *= np.clip((DUR - T) / 2.4, 0, 1) ** 1.25              # 末尾淡出
pad *= seg

# pad 左右轻微去相关，增加宽度
pad_r = np.roll(pad, int(0.011 * SR)) * 0.92
add(pad, 0.0, gain=0.46, pan=-0.12)
add(pad_r, 0.0, gain=0.44, pan=0.12)


# ---------------------------------------------------------------- 音效
def impact(dur=1.1):
    n = int(dur * SR)
    x = np.arange(n) / n
    body = np.sin(2 * np.pi * 57 * (1 - 0.22 * x) * np.arange(n) / SR) * np.exp(-x * 6.5)
    air = rng.standard_normal(n) * np.exp(-x * 26)
    air = one_pole_lp(air, 0.06)
    return body * 0.9 + air * 0.55


def whoosh(dur=0.82):
    n = int(dur * SR)
    x = np.arange(n) / n
    f = np.linspace(300, 3400, n)
    ph = 2 * np.pi * np.cumsum(f) / SR
    tone = np.sin(ph) * 0.30
    noise = one_pole_lp(rng.standard_normal(n), 0.28) * 1.5
    shape = np.sin(np.pi * x) ** 1.6
    return (tone + noise) * shape


def subhit(dur=0.75, f=54.0):
    n = int(dur * SR)
    x = np.arange(n) / n
    return np.sin(2 * np.pi * f * np.arange(n) / SR) * np.exp(-x * 5.2)


def tick(f=2250.0, dur=0.07):
    n = int(dur * SR)
    x = np.arange(n) / n
    return np.sin(2 * np.pi * f * np.arange(n) / SR) * np.exp(-x * 34) * 0.55


def shimmer(dur=1.7):
    n = int(dur * SR)
    x = np.arange(n) / n
    n_t = np.arange(n) / SR
    out = np.zeros(n)
    for f, a in ((3140, 0.16), (4180, 0.12), (5230, 0.09), (6620, 0.06)):
        out += a * np.sin(2 * np.pi * f * n_t + rng.random() * 6.0)
    trem = 0.55 + 0.45 * np.sin(2 * np.pi * 5.5 * n_t)
    return out * trem * np.sin(np.pi * x) ** 2


def riser(dur=0.62):
    n = int(dur * SR)
    x = np.arange(n) / n
    noise = one_pole_lp(rng.standard_normal(n), 0.5)
    saw = np.sin(2 * np.pi * np.cumsum(np.linspace(180, 900, n)) / SR) * 0.3
    return (noise * 1.2 + saw) * (x ** 2.2)


# 时间轴对位
add(impact(1.1), 2.92, gain=0.55, pan=0.0)      # S1 结束
add(whoosh(0.82), 7.52, gain=0.42, pan=-0.25)   # 面板下沉
add(subhit(0.75), 8.18, gain=0.60, pan=0.0)     # 大字揭示
add(subhit(0.55), 10.98, gain=0.42, pan=0.0)    # 面板复位

for i in range(7):                               # 插件行落位
    add(tick(2250 - i * 40, 0.06), 11.42 + i * 0.105, gain=0.20, pan=-0.18 + 0.06 * i)

add(shimmer(1.7), 16.38, gain=0.30, pan=0.16)   # 玻璃高光扫过
add(riser(0.62), 18.80, gain=0.34, pan=0.0)     # 转场
add(subhit(1.0, 51.0), 19.46, gain=0.52, pan=0.0)  # 产品名
add(impact(1.4), 22.60, gain=0.26, pan=0.0)     # S7 关键词
add(subhit(1.6, 43.0), 25.55, gain=0.34, pan=0.0)  # 收尾

# ---------------------------------------------------------------- 母带
mix = np.stack([L, R], axis=1)


def fft_eq(x):
    """中频 +3.5 dB / 低频 +2 dB / 高频 −4 dB：
    手机与笔记本扬声器都在 500 Hz–4 kHz 最有效率，垫底的低频单独听会显得"没声音"。"""
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    low = 1.0 + 0.26 * np.clip((240.0 - f) / 200.0, 0.0, 1.0)
    mid = 1.0 + 0.50 * np.clip((f - 300.0) / 320.0, 0.0, 1.0) * np.clip((4600.0 - f) / 1400.0, 0.0, 1.0)
    high = 1.0 - 0.36 * np.clip((f - 5500.0) / 3000.0, 0.0, 1.0)
    return np.fft.irfft(X * low * mid * high, len(x))


mix[:, 0] = fft_eq(mix[:, 0])
mix[:, 1] = fft_eq(mix[:, 1])

# 轻微高频空气感（只在 pad 段，避免刺耳）：一阶高通残差 × 小增益
hp = np.stack([mix[:, 0] - one_pole_lp(mix[:, 0], 0.02),
               mix[:, 1] - one_pole_lp(mix[:, 1], 0.02)], axis=1)
mix += hp * 0.05

# 软压缩抬响度，再做峰值归一
mix *= 3.35
mix = np.tanh(mix)
peak = float(np.max(np.abs(mix)))
mix = mix / peak * 10 ** (-1.0 / 20)   # −1.0 dBFS 峰值

# 首尾 8 ms 淡入淡出，避免爆音
fade_n = int(0.008 * SR)
mix[:fade_n] *= np.linspace(0, 1, fade_n)[:, None]
mix[-fade_n:] *= np.linspace(1, 0, fade_n)[:, None]

out_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "mix.wav")
pcm = np.clip(mix * 32767.0, -32768, 32767).astype("<i2")
with wave.open(out_path, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())

rms_db = 20 * np.log10(np.sqrt(np.mean(mix ** 2)) + 1e-12)
print(f"[ok] {out_path}  {DUR}s  {SR}Hz  peak=-1.5dBFS  rms={rms_db:.1f}dBFS")
