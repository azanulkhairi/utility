import numpy as np
from pathlib import Path
from moviepy import AudioFileClip


def extract_rms(audio_path, fps=30):
    clip = AudioFileClip(str(audio_path))
    dur = clip.duration
    samples = clip.to_soundarray(fps=clip.fps)
    clip.close()
    if samples.ndim == 2:
        samples = samples.mean(axis=1)
    n_frames = max(1, int(dur * fps))
    hop = max(1, len(samples) // n_frames)
    rms = []
    for i in range(0, len(samples), hop):
        chunk = samples[i : i + hop]
        rms.append(float(np.sqrt(np.mean(chunk ** 2))) if len(chunk) > 0 else 0.0)
    if len(rms) < n_frames:
        rms.extend([0.0] * (n_frames - len(rms)))
    rms = rms[:n_frames]
    arr = np.array(rms)
    mx = arr.max()
    if mx > 1e-10:
        arr = arr / mx
    arr = np.where(arr > 0.015, arr * 0.6 + 0.4, 0.02)
    return arr.tolist()
