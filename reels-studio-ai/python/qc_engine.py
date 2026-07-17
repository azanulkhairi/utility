#!/usr/bin/env python3
"""
OpenStudio AI — QC Video Analyzer
Extracts frame-level metrics from a video file for quality control.
"""

import json
import sys
import os
import subprocess
import tempfile
import struct

import cv2
import numpy as np


def probe_video(video_path):
    """Get video metadata using ffprobe."""
    cmd = [
        "ffprobe", "-v", "quiet", "-print_format", "json",
        "-show_format", "-show_streams", video_path
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
    return json.loads(result.stdout)


def extract_frames(video_path, sample_interval=1.0, max_frames=300):
    """Extract evenly-spaced frames from the video for analysis."""
    probe = probe_video(video_path)
    video_stream = next((s for s in probe["streams"] if s["codec_type"] == "video"), None)
    if not video_stream:
        return [], 0, 0

    duration = float(probe["format"]["duration"])
    fps_num, fps_den = map(int, video_stream["r_frame_rate"].split("/"))
    fps = fps_num / fps_den if fps_den else 30
    total_frames = int(duration * fps)

    n_samples = min(int(duration / sample_interval), max_frames)
    frame_indices = [int(i * total_frames / n_samples) for i in range(n_samples)]

    frames = []
    for fi in frame_indices:
        ts = fi / fps
        cmd = [
            "ffmpeg", "-y", "-ss", str(ts), "-i", video_path,
            "-vframes", "1", "-f", "rawvideo", "-pix_fmt", "rgb24",
            "-s", "320x180",  # small size for speed
            "pipe:1"
        ]
        result = subprocess.run(cmd, capture_output=True)
        if len(result.stdout) >= 320 * 180 * 3:
            arr = np.frombuffer(result.stdout, dtype=np.uint8).reshape(180, 320, 3)
            frames.append({"timestamp": ts, "frame_index": fi, "data": arr})

    return frames, duration, fps


def analyze_brightness(frame_data):
    """Average brightness across the frame (0-255)."""
    gray = cv2.cvtColor(frame_data, cv2.COLOR_RGB2GRAY)
    return float(np.mean(gray))


def analyze_exposure(frame_data):
    """Detect over-exposed or under-exposed pixels."""
    gray = cv2.cvtColor(frame_data, cv2.COLOR_RGB2GRAY).astype(np.float32)
    total = gray.size
    under = float(np.sum(gray < 20)) / total
    over = float(np.sum(gray > 235)) / total
    return {"under_exposed": under, "over_exposed": over}


def detect_black_frame(frame_data, threshold=10):
    """Check if frame is mostly black (all pixels below threshold)."""
    gray = cv2.cvtColor(frame_data, cv2.COLOR_RGB2GRAY)
    dark_pct = float(np.sum(gray < threshold)) / gray.size
    return dark_pct > 0.98


def detect_frozen_frame(prev, curr, threshold=5):
    """Detect if consecutive frames are nearly identical."""
    if prev is None or curr is None:
        return False
    diff = cv2.absdiff(cv2.cvtColor(prev, cv2.COLOR_RGB2GRAY),
                       cv2.cvtColor(curr, cv2.COLOR_RGB2GRAY))
    mean_diff = float(np.mean(diff))
    return mean_diff < threshold


def detect_empty_frame(frame_data, edge_threshold=30):
    """Detect frames with virtually no content (no edges detected)."""
    gray = cv2.cvtColor(frame_data, cv2.COLOR_RGB2GRAY)
    edges = cv2.Canny(gray, 50, 150)
    edge_ratio = float(np.sum(edges > 0)) / edges.size
    return edge_ratio < 0.005


def analyze_video(video_path):
    """Run all frame-level analyses on the video."""
    print(f"[QC-Video] Analyzing: {video_path}", flush=True)

    frames_raw, duration, fps = extract_frames(video_path, sample_interval=2.0)
    print(f"[QC-Video] Sampled {len(frames_raw)} frames from {duration:.1f}s at {fps:.1f}fps", flush=True)

    results = {
        "duration": duration,
        "fps": fps,
        "total_samples": len(frames_raw),
        "brightness": {"values": [], "min": 255, "max": 0, "avg": 0},
        "exposure": {"under_exposed_avg": 0, "over_exposed_avg": 0},
        "black_frames": [],
        "frozen_frames": [],
        "empty_frames": [],
    }

    prev_frame = None
    brightness_sum = 0
    under_sum = 0
    over_sum = 0

    for i, frame in enumerate(frames_raw):
        data = frame["data"]
        ts = frame["timestamp"]

        # Brightness
        b = analyze_brightness(data)
        results["brightness"]["values"].append({"timestamp": ts, "value": b})
        results["brightness"]["min"] = min(results["brightness"]["min"], b)
        results["brightness"]["max"] = max(results["brightness"]["max"], b)
        brightness_sum += b

        # Exposure
        exp = analyze_exposure(data)
        under_sum += exp["under_exposed"]
        over_sum += exp["over_exposed"]

        # Black frame
        if detect_black_frame(data):
            results["black_frames"].append({"timestamp": ts, "frame": frame["frame_index"]})

        # Empty frame
        if detect_empty_frame(data):
            results["empty_frames"].append({"timestamp": ts, "frame": frame["frame_index"]})

        # Frozen frame
        if i > 0 and detect_frozen_frame(prev_frame, data):
            results["frozen_frames"].append({"timestamp": ts, "frame": frame["frame_index"]})

        prev_frame = data

    n = len(frames_raw)
    results["brightness"]["avg"] = brightness_sum / n if n else 0
    results["exposure"]["under_exposed_avg"] = under_sum / n if n else 0
    results["exposure"]["over_exposed_avg"] = over_sum / n if n else 0

    print(f"[QC-Video] Avg brightness: {results['brightness']['avg']:.1f}", flush=True)
    print(f"[QC-Video] Black frames: {len(results['black_frames'])}", flush=True)
    print(f"[QC-Video] Frozen frames: {len(results['frozen_frames'])}", flush=True)
    print(f"[QC-Video] Empty frames: {len(results['empty_frames'])}", flush=True)

    return results


def main():
    if len(sys.argv) < 3:
        print("Usage: python qc_engine.py <video.mp4> <output.json>")
        sys.exit(1)

    video_path = sys.argv[1]
    output_path = sys.argv[2]

    if not os.path.exists(video_path):
        print(f"Error: video not found: {video_path}")
        sys.exit(1)

    results = analyze_video(video_path)

    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)

    print(f"[QC-Video] Results written to: {output_path}", flush=True)


if __name__ == "__main__":
    main()
