"""
OpenStudio AI — Music Engine v1.0
Procedural background music generation using pure numpy.
Zero external API calls — fully free, no license costs.
"""

import numpy as np
import math
import struct
import wave as wav_mod
import os

SAMPLE_RATE = 44100

def generate_background_music(duration_seconds, style="cinematic_ambient", output_path=None):
    """
    Generate procedural background music.
    
    Styles:
    - cinematic_ambient: sweeping pads, slow evolution
    - uplifting: major key, bright, energetic
    - tension: minor key, dark, building
    - calm: soft piano-like, gentle
    - energetic: driving beat, motivational
    """
    n_samples = int(SAMPLE_RATE * duration_seconds)
    t = np.linspace(0, duration_seconds, n_samples, endpoint=False)
    
    if style == "uplifting":
        audio = _generate_uplifting(t, duration_seconds)
    elif style == "tension":
        audio = _generate_tension(t, duration_seconds)
    elif style == "calm":
        audio = _generate_calm(t, duration_seconds)
    elif style == "energetic":
        audio = _generate_energetic(t, duration_seconds)
    else:
        audio = _generate_cinematic_ambient(t, duration_seconds)
    
    # Normalize
    peak = np.max(np.abs(audio))
    if peak > 0:
        audio = audio / peak * 0.4
    
    # Fade in/out
    fade_len = min(int(SAMPLE_RATE * 0.5), n_samples // 4)
    if fade_len > 0:
        fade_in = np.linspace(0, 1, fade_len)
        audio[:fade_len] *= fade_in
        audio[-fade_len:] *= fade_in[::-1]
    
    audio_int16 = (audio * 32767).astype(np.int16)
    
    if output_path:
        with wav_mod.open(output_path, 'w') as f:
            f.setnchannels(1)
            f.setsampwidth(2)
            f.setframerate(SAMPLE_RATE)
            f.writeframes(audio_int16.tobytes())
    
    return audio_int16


def _generate_cinematic_ambient(t, duration):
    """Slow evolving pads — like Hans Zimmer-lite."""
    audio = np.zeros_like(t)
    # Bass pad
    audio += 0.3 * np.sin(2 * np.pi * 55 * t + 0.5 * np.sin(2 * np.pi * 0.1 * t))
    # Mid pad with slow LFO
    lfo = 0.3 * np.sin(2 * np.pi * 0.05 * t)
    audio += 0.2 * np.sin(2 * np.pi * (130 + lfo * 20) * t)
    audio += 0.15 * np.sin(2 * np.pi * (220 + lfo * 30) * t)
    # High shimmer
    for freq in [440, 880, 1320]:
        audio += 0.05 * np.sin(2 * np.pi * freq * t + np.sin(2 * np.pi * 0.03 * t) * 2)
    # Slow swell
    swell = np.linspace(0, 1, len(t)) ** 0.5
    audio *= swell
    return audio


def _generate_uplifting(t, duration):
    """Bright major-key progression, building energy."""
    audio = np.zeros_like(t)
    # Chord progression: C - G - Am - F (I - V - vi - IV)
    chord_dur = duration / 4
    chords = [
        (261.63, 329.63, 392.00),  # C major
        (392.00, 493.88, 587.33),  # G major
        (440.00, 523.25, 659.25),  # Am
        (349.23, 440.00, 523.25),  # F major
    ]
    for i, (root, third, fifth) in enumerate(chords):
        start = int(i * chord_dur * SAMPLE_RATE)
        end = int((i + 1) * chord_dur * SAMPLE_RATE)
        if end > len(t):
            end = len(t)
        seg = t[start:end]
        local_t = seg - seg[0]
        # Root
        audio[start:end] += 0.15 * np.sin(2 * np.pi * root * seg)
        # Third (with slight detune for warmth)
        audio[start:end] += 0.10 * np.sin(2 * np.pi * third * seg)
        audio[start:end] += 0.08 * np.sin(2 * np.pi * third * 1.01 * seg)
        # Fifth
        audio[start:end] += 0.12 * np.sin(2 * np.pi * fifth * seg)
        # Higher octave shimmer
        audio[start:end] += 0.03 * np.sin(2 * np.pi * root * 2 * seg + 0.3 * np.sin(local_t * 0.5))
    
    # Arpeggio overlay
    arp_notes = [523.25, 659.25, 783.99, 1046.50]
    for j, note in enumerate(arp_notes):
        phase = np.sin(2 * np.pi * 2.0 * t + j * np.pi / 2)
        gate = (phase > 0).astype(float)
        audio += 0.04 * gate * np.sin(2 * np.pi * note * t)
    
    return audio


def _generate_tension(t, duration):
    """Dark minor-key with building intensity — for challenge/revelation moments."""
    audio = np.zeros_like(t)
    # Droning bass
    audio += 0.35 * np.sin(2 * np.pi * 49 * t)  # G
    audio += 0.20 * np.sin(2 * np.pi * 61.74 * t) * 0.5  # C#/Db
    # Dissonant mid
    audio += 0.10 * np.sin(2 * np.pi * 110 * t + 0.8 * np.sin(2 * np.pi * 0.2 * t))
    audio += 0.08 * np.sin(2 * np.pi * 138.59 * t)  # C#
    # Heart-beat pulse
    pulse_rate = 1.0  # Hz
    pulse = (np.sin(2 * np.pi * pulse_rate * t) * 0.5 + 0.5) ** 4
    pulse = pulse * 0.15
    audio += pulse
    # Slow filter sweep
    sweep = np.linspace(0.3, 1.0, len(t))
    noise = np.random.randn(len(t)) * 0.02 * sweep
    noise = np.convolve(noise, np.ones(100) / 100, mode='same')
    audio += noise
    # Build-up
    build = np.linspace(0.5, 1.0, len(t))
    audio *= build
    return audio


def _generate_calm(t, duration):
    """Gentle, soft — for reflective moments."""
    audio = np.zeros_like(t)
    # Soft pad
    audio += 0.25 * np.sin(2 * np.pi * 65.41 * t)  # C2
    audio += 0.15 * np.sin(2 * np.pi * 98.00 * t)  # G2
    audio += 0.10 * np.sin(2 * np.pi * 130.81 * t)  # C3
    # Gentle pulse
    pulse = 0.5 + 0.5 * np.sin(2 * np.pi * 0.25 * t)
    audio *= pulse ** 0.5
    # High harmonics (soft)
    for freq in [523, 659, 785]:
        vib = np.sin(2 * np.pi * 4 * t) * 3
        audio += 0.03 * np.sin(2 * np.pi * (freq + vib) * t)
    return audio


def _generate_energetic(t, duration):
    """Driving beat, motivational — for action/CTA sections."""
    audio = np.zeros_like(t)
    # Kick drum
    kick_pattern = np.zeros_like(t)
    beat_interval = SAMPLE_RATE // 2  # 120 BPM
    for i in range(0, len(t), beat_interval):
        env = np.exp(-np.arange(min(beat_interval, len(t) - i)) / (SAMPLE_RATE * 0.05))
        kick = np.sin(2 * np.pi * 60 * np.arange(min(beat_interval, len(t) - i)) / SAMPLE_RATE)
        kick_pattern[i:i + min(beat_interval, len(t) - i)] += env * kick
    audio += 0.3 * kick_pattern
    
    # Hi-hat
    hat_interval = SAMPLE_RATE // 4
    noise = np.random.randn(len(t))
    hat = np.zeros_like(t)
    for i in range(0, len(t), hat_interval):
        env = np.exp(-np.arange(min(hat_interval, len(t) - i)) / (SAMPLE_RATE * 0.02))
        hat[i:i + min(hat_interval, len(t) - i)] += env * 0.08
    audio += hat * noise
    
    # Bass line
    bass_notes = [65.41, 65.41, 73.42, 73.42, 98.00, 98.00, 87.31, 87.31]
    note_len = SAMPLE_RATE // 2
    for i, note in enumerate(bass_notes):
        start = i * note_len
        if start >= len(t):
            break
        end = min(start + note_len, len(t))
        seg = np.arange(end - start) / SAMPLE_RATE
        audio[start:end] += 0.12 * np.sin(2 * np.pi * note * seg)
    
    # Synth pad
    audio += 0.08 * np.sin(2 * np.pi * 261.63 * t + 0.5 * np.sin(2 * np.pi * 0.3 * t))
    audio += 0.06 * np.sin(2 * np.pi * 329.63 * t)
    
    # Build energy over time
    energy = np.linspace(0.7, 1.3, len(t))
    audio *= energy
    
    return audio


def generate_music_for_emotion(emotion, duration_seconds, output_path=None):
    """Generate music matching an emotional target."""
    style_map = {
        "curiosity": "cinematic_ambient",
        "wonder": "cinematic_ambient",
        "awe": "cinematic_ambient",
        "anticipation": "tension",
        "reverence": "calm",
        "satisfaction": "calm",
        "urgency": "tension",
        "inspiration": "uplifting",
        "aspiration": "uplifting",
        "mystery": "tension",
        "focus": "calm",
        "hope": "uplifting",
        "fear": "tension",
        "anger": "energetic",
        "joy": "uplifting",
        "sadness": "calm",
        "surprise": "tension",
        "excitement": "energetic",
        "neutral": "cinematic_ambient",
    }
    style = style_map.get(emotion.lower(), "cinematic_ambient")
    return generate_background_music(duration_seconds, style, output_path)


if __name__ == "__main__":
    import sys
    duration = float(sys.argv[1]) if len(sys.argv) > 1 else 30.0
    style = sys.argv[2] if len(sys.argv) > 2 else "cinematic_ambient"
    out = sys.argv[3] if len(sys.argv) > 3 else "test_music.wav"
    generate_background_music(duration, style, out)
    print(f"Generated {out}: {duration}s, style={style}")
