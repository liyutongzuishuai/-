#!/usr/bin/env python3
"""Locally synthesised 20 s seamless ambient pad (A minor, no percussion).

Every partial frequency is snapped to an integer multiple of 1/T, so each sine
completes a whole number of cycles inside the loop and the loop point is
phase-continuous. Amplitude LFOs use integer cycle counts for the same reason,
and the air layer is built as a periodic FFT spectrum, so it loops seamlessly.
"""
import numpy as np, wave, os

SR = 48000
DUR = 20.0
N = int(round(SR * DUR))
T = N / SR
OUT = "/home/lancetfish/Documents/deepseek-harness/default-workspace/plugin-organizer/project-intro-video/audio/background/bed.wav"


def snap(f):
    """Quantise a frequency to the loop grid (k / T)."""
    return round(f * T) / T


def lfo(n_cycles, phase):
    return 0.5 * (1.0 + np.sin(2.0 * np.pi * n_cycles * np.arange(N) / N + phase))


def build(seed):
    rng = np.random.default_rng(seed)
    t = np.arange(N) / N  # 0..1 over the loop
    sig = np.zeros(N)

    # (freq Hz, amplitude, LFO cycle count, LFO depth, phase)
    voices = [
        (55.00, 0.300, 1, 0.18, 0.0),   # A1 low bed
        (82.40, 0.150, 2, 0.22, 1.1),   # E2
        (110.00, 0.220, 1, 0.20, 2.3),  # A2
        (164.80, 0.090, 3, 0.30, 0.7),  # E3
        (196.00, 0.070, 2, 0.35, 4.0),  # G3 (minor 7 colour)
        (220.00, 0.120, 1, 0.25, 5.2),  # A3
        (220.25, 0.060, 4, 0.40, 3.1),  # slow beat pair (4 s period, loops exactly)
        (261.65, 0.080, 2, 0.30, 1.9),  # C4
        (261.90, 0.040, 3, 0.45, 5.7),  # detuned partner
        (329.65, 0.050, 3, 0.35, 2.6),  # E4
        (440.10, 0.022, 4, 0.50, 0.4),  # A4 shimmer
        (523.30, 0.012, 5, 0.55, 3.9),  # C5 air
    ]
    for f, amp, k, depth, ph in voices:
        fs = snap(f)
        m = amp * (1.0 - depth + depth * 2.0 * lfo(k, ph))
        sig += m * np.sin(2.0 * np.pi * fs * np.arange(N) / SR + ph)

    # soft 2nd/3rd harmonics give body without harshness
    for f, amp in [(110.00, 0.045), (164.80, 0.030), (220.00, 0.026), (261.65, 0.018)]:
        sig += amp * np.sin(2.0 * np.pi * snap(2.0 * f) * np.arange(N) / SR + 0.5)
        sig += 0.4 * amp * np.sin(2.0 * np.pi * snap(3.0 * f) * np.arange(N) / SR + 1.7)

    # band-limited periodic "air": random phases on low bins only -> exactly periodic
    spec = np.zeros(N // 2 + 1, dtype=complex)
    freqs = np.fft.rfftfreq(N, 1.0 / SR)
    band = (freqs >= 90.0) & (freqs <= 1800.0)
    amp = np.zeros_like(freqs)
    amp[band] = (freqs[band] / 90.0) ** -1.1
    spec[band] = amp[band] * np.exp(2j * np.pi * rng.random(band.sum()))
    air = np.fft.irfft(spec, N)
    air /= np.abs(air).max() + 1e-12
    sig += air * 0.006

    sig -= sig.mean()
    return sig


def main():
    left = build(20261101)
    right = build(7712)
    st = np.stack([left, right], axis=1)
    st /= np.abs(st).max()
    st *= 10.0 ** (-18.0 / 20.0)  # peak exactly -18 dBFS
    pcm = np.clip(np.round(st * 32767.0), -32768, 32767).astype("<i2")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with wave.open(OUT, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())

    # seam report
    x = st[:, 0]
    step_interior = np.abs(np.diff(x)).max()
    seam = abs(x[0] - x[-1])
    peaks = np.abs(st).max()
    rms = np.sqrt((st ** 2).mean())
    print(f"bed.wav written: {SR}Hz stereo 16-bit, {N/SR:.3f}s, peak={20*np.log10(peaks):.2f} dBFS, "
          f"rms={20*np.log10(rms):.2f} dBFS")
    print(f"loop seam: |x[0]-x[-1]|={seam:.3e} vs max interior step {step_interior:.3e} "
          f"(ratio {seam/step_interior:.2f}) -> {'seamless' if seam <= step_interior else 'DISCONTINUITY'}")


if __name__ == "__main__":
    main()
