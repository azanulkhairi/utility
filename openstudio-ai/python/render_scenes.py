"""
OpenStudio AI — Scene-only render (project-level feature), SRT-synced.

Renders each scene as a SEPARATE high-quality mp4 (reusing render_engine.build_shot),
but EVERY timing decision (scene duration, burned subtitles, voiceover cut) is driven
by the REAL voiceover timing in `voiceover.srt` (edge-tts), NOT the planned timeline
durations. This guarantees the scene video, its burned subtitles, and its voiceover
segment are all perfectly aligned.

No final concatenated video is produced — intended for manual assembly (DaVinci).

Usage:
    python render_scenes.py <timeline.json> <voiceover.wav> <voiceover.srt> <output_dir>

Outputs (in output_dir):
    scene_01.mp4, scene_02.mp4, ...   (video + subtitles burned from real SRT timing)
    scene_01_voice.wav, ...           (voiceover segment cut at real SRT boundaries)
    scene_01.srt, ...                 (per-scene subtitles, rebased to 0, for reference)
    voiceover_full.wav                (copy of the full voiceover)
    scenes_manifest.json              (real start/end per scene + assembly notes)
"""
import os
import sys
import json
import shutil
import subprocess
import gc
import re

from render_engine import build_shot, load_json, WIDTH, HEIGHT, FPS, concatenate_videoclips


def parse_srt(path):
    """Return list of {start, end, text} with seconds (float)."""
    text = open(path, "r", encoding="utf-8").read()
    blocks = re.split(r"\n\s*\n", text.strip())
    out = []
    for b in blocks:
        lines = [l for l in b.splitlines() if l.strip()]
        if len(lines) < 2:
            continue
        # find the timecode line (contains -->)
        tc = next((l for l in lines if "-->" in l), None)
        if not tc:
            continue
        m = re.match(r"(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})", tc)
        if not m:
            continue
        def to_sec(a, b, c, d):
            return int(a) * 3600 + int(b) * 60 + int(c) + int(d) / 1000.0
        start = to_sec(*m.groups()[:4])
        end = to_sec(*m.groups()[4:])
        # text = everything after the timecode line
        idx = lines.index(tc)
        txt = " ".join(lines[idx + 1:]).strip()
        out.append({"start": start, "end": end, "text": txt})
    return out


def _tokens(s):
    return set(re.findall(r"\w+", s.lower()))


_STOP = set("dan yang di ke pada untuk dengan akan ini itu adalah dari dalam oleh ke oleh "
             "kamu kami kita mereka apa mengapa bagaimana ketika karena jika secara agar "
             "sebuah seorang para satu dua tiga bisa harus tidak jadi sudah punya".split())


def assign_srt_to_scenes(srt_entries, scenes):
    """Assign each SRT sentence to the timeline scene whose shot-subtitles best match it."""
    flat = []
    for si, scene in enumerate(scenes):
        for sh in scene.get("shots", []):
            for sub in sh.get("subtitles", []):
                flat.append((si, sub.get("text", "")))
    assignment = {i: [] for i in range(len(scenes))}
    for e in srt_entries:
        etext = e["text"]
        prefix = etext[:30]
        # Strong signal: the SRT sentence (or its prefix) is literally inside one scene's text.
        contained = [si for si, _ in flat if prefix and prefix.lower() in _.lower()]
        if len(contained) == 1:
            assignment[contained[0]].append(e)
            continue
        # Fallback: content-word overlap (stopwords removed).
        et = _tokens(etext) - _STOP
        best_si, best_score = 0, -1
        for si, subtext in flat:
            score = len(et & (_tokens(subtext) - _STOP))
            if score > best_score:
                best_score, best_si = score, si
        assignment[best_si].append(e)
    return assignment


def write_scene_srt(entries, real_start, path):
    """Write a per-scene SRT rebased to 0 (relative to scene start)."""
    lines = []
    for i, e in enumerate(entries, 1):
        s = max(0.0, e["start"] - real_start)
        en = max(s + 0.04, e["end"] - real_start)
        def fmt(t):
            h = int(t // 3600); m = int((t % 3600) // 60); sec = t % 60
            return f"{h:02d}:{m:02d}:{sec:06.3f}".replace(".", ",")
        lines.append(str(i))
        lines.append(f"{fmt(s)} --> {fmt(en)}")
        lines.append(e["text"])
        lines.append("")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


def build_raw_scene(scene, si, real_duration, assets_dir, out_dir):
    """Build scene video (shots only, no subtitles) scaled to fill real_duration."""
    out_path = os.path.join(out_dir, f"scene_{si + 1:02d}_raw.mp4")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 5000:
        print(f"[Scene {si + 1:02d}] SKIP raw (exists)")
        return out_path

    shots = scene.get("shots", [])
    planned = sum(float(sh.get("duration", 4.0)) for sh in shots) or 1.0
    scale = real_duration / planned
    shot_clips = []
    for shi, shot in enumerate(shots):
        sd = dict(shot)
        sd["duration"] = max(0.1, float(shot.get("duration", 4.0)) * scale)
        sd["subtitles"] = []  # suppress planned (mis-timed) subtitle burn
        clip = build_shot(sd, assets_dir, (WIDTH, HEIGHT))
        shot_clips.append(clip)
    if not shot_clips:
        return None
    video = concatenate_videoclips(shot_clips, method="compose")
    video.write_videofile(out_path, fps=FPS, codec="libx264", preset="fast",
                          audio_codec=None, ffmpeg_params=["-crf", "23", "-pix_fmt", "yuv420p"],
                          logger=None)
    del video
    gc.collect()
    return out_path


def main():
    args = sys.argv[1:]
    if len(args) < 4:
        print("Usage: python render_scenes.py <timeline.json> <voiceover.wav> <voiceover.srt> <output_dir>")
        sys.exit(1)
    timeline_path, voice_path, srt_path, output_dir = args[0], args[1], args[2], args[3]
    os.makedirs(output_dir, exist_ok=True)

    timeline = load_json(timeline_path)
    scenes = timeline.get("scenes", [])
    srt_entries = parse_srt(srt_path)
    print(f"Scenes: {len(scenes)} | SRT entries: {len(srt_entries)}")

    assignment = assign_srt_to_scenes(srt_entries, scenes)

    # Resolve assets dir the same way render_engine does.
    pipeline_dir = os.path.dirname(os.path.dirname(timeline_path)) \
        if "publish" not in timeline_path else os.path.dirname(os.path.dirname(os.path.dirname(timeline_path)))
    assets_dir = os.path.join(pipeline_dir, "assets")

    if os.path.exists(voice_path):
        shutil.copy2(voice_path, os.path.join(output_dir, "voiceover_full.wav"))

    manifest_scenes = []
    for si, scene in enumerate(scenes):
        entries = assignment.get(si, [])
        if not entries:
            print(f"[Scene {si + 1:02d}] WARNING: no SRT match — using planned duration, no voice")
            planned = float(scene.get("duration", 4.0))
            raw = build_raw_scene(scene, si, planned, assets_dir, output_dir)
            manifest_scenes.append({
                "index": si + 1, "name": scene.get("name", ""),
                "start": None, "end": None, "duration": round(planned, 4),
                "video": os.path.basename(raw) if raw else None, "voice": None, "srt": None,
            })
            continue

        real_start = min(e["start"] for e in entries)
        real_end = max(e["end"] for e in entries)
        real_dur = real_end - real_start
        print(f"[Scene {si + 1:02d}] {scene.get('name','')} real {real_start:.2f}-{real_end:.2f}s ({real_dur:.2f}s, {len(entries)} subs)")

        raw = build_raw_scene(scene, si, real_dur, assets_dir, output_dir)
        if not raw:
            continue

        # Per-scene rebased SRT + burn subtitles via ffmpeg (real timing).
        srt_out = os.path.join(output_dir, f"scene_{si + 1:02d}.srt")
        write_scene_srt(entries, real_start, srt_out)
        final_mp4 = os.path.join(output_dir, f"scene_{si + 1:02d}.mp4")
        subprocess.run([
            "ffmpeg", "-y", "-i", raw,
            "-vf", "subtitles='scene_%02d.srt':force_style='FontName=Arial,FontSize=20,Outline=2,Shadow=1'" % (si + 1),
            "-c:v", "libx264", "-crf", "23", "-pix_fmt", "yuv420p", final_mp4,
        ], capture_output=True, cwd=output_dir)

        # Cut voiceover at REAL boundaries.
        voice_out = os.path.join(output_dir, f"scene_{si + 1:02d}_voice.wav")
        subprocess.run([
            "ffmpeg", "-y", "-ss", f"{real_start:.4f}", "-t", f"{real_dur:.4f}",
            "-i", voice_path, "-c", "copy", voice_out,
        ], capture_output=True)

        # Remove the raw intermediate.
        try:
            os.remove(raw)
        except Exception:
            pass

        manifest_scenes.append({
            "index": si + 1, "name": scene.get("name", ""),
            "start": round(real_start, 4), "end": round(real_end, 4),
            "duration": round(real_dur, 4),
            "video": f"scene_{si + 1:02d}.mp4",
            "voice": f"scene_{si + 1:02d}_voice.wav",
            "srt": f"scene_{si + 1:02d}.srt",
        })

    manifest = {
        "timeline": os.path.basename(timeline_path),
        "voiceover": os.path.basename(voice_path),
        "srt": os.path.basename(srt_path),
        "resolution": f"{WIDTH}x{HEIGHT}", "fps": FPS,
        "scenes": manifest_scenes,
        "assembly_notes": (
            "Every scene is timed from voiceover.srt (real TTS timing). scene_NN.mp4 already "
            "has subtitles burned at the correct times, and scene_NN_voice.wav is the exact "
            "voiceover segment for that scene. Drop scene_NN.mp4 and scene_NN_voice.wav together "
            "on the timeline (no gaps) and they are synced. Absolute start/end are in 'start'/'end'."
        ),
    }
    with open(os.path.join(output_dir, "scenes_manifest.json"), "w") as f:
        json.dump(manifest, f, indent=2)

    total = sum((s["duration"] or 0) for s in manifest_scenes)
    print(f"\nDone. {len(manifest_scenes)} scenes -> {output_dir}")
    print(f"Total synced duration: {total:.2f}s")


if __name__ == "__main__":
    main()
