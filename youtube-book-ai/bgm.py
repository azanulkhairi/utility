import numpy as np
import math
from pathlib import Path
import wave


def _lowpass(signal, strength=0.95):
    out = np.zeros_like(signal)
    for i in range(1, len(signal)):
        out[i] = strength * out[i - 1] + (1 - strength) * signal[i]
    return out


def generate_ambient(duration_sec, sr=44100):
    n = int(sr * duration_sec)
    t = np.linspace(0, duration_sec, n, endpoint=False)

    chords = [
        [261.63, 329.63, 392.00],
        [293.66, 369.99, 440.00],
        [329.63, 392.00, 493.88],
        [246.94, 311.13, 369.99],
        [220.00, 277.18, 329.63],
        [261.63, 311.13, 392.00],
    ]

    chord_len = n // len(chords)
    signal = np.zeros(n)

    for ci, freqs in enumerate(chords):
        start = ci * chord_len
        end = start + chord_len if ci < len(chords) - 1 else n
        seg_len = end - start
        seg_t = t[start:end] - t[start]

        for fi, f in enumerate(freqs):
            vol = 0.3 + 0.2 * math.sin(ci * 1.5 + fi)
            sig = np.sin(2 * np.pi * f * seg_t) * vol
            sig += np.sin(2 * np.pi * f * 0.5 * seg_t) * vol * 0.35
            sig += np.sin(2 * np.pi * f * 2 * seg_t) * vol * 0.08
            signal[start:end] += sig

    signal /= len(chords[0])

    noise = np.random.randn(n) * 0.08
    noise = _lowpass(noise, 0.98)
    signal += noise

    lfo = 0.5 + 0.5 * np.sin(2 * np.pi * 0.1 * t)
    signal *= lfo

    signal += 0.04 * np.sin(2 * np.pi * 55 * t)
    signal += 0.03 * np.sin(2 * np.pi * 65.41 * t)

    fade = np.ones(n)
    fade_len = int(sr * 4)
    fade[:fade_len] = np.linspace(0, 1, fade_len)
    fade[-fade_len:] = np.linspace(1, 0, fade_len)
    signal *= fade

    peak = np.max(np.abs(signal))
    if peak > 0:
        signal = signal / peak * 0.06
    return (signal * 32767).astype(np.int16)


def write_wav(signal, output_path, sr=44100):
    p = Path(output_path)
    p.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(p), "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(signal.tobytes())
    return str(p)


def generate_bgm(duration_sec, output_path):
    signal = generate_ambient(duration_sec)
    return write_wav(signal, output_path)
