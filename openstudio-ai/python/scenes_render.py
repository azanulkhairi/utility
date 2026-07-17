"""
Render per-scene MP4 with Ken Burns zoompan + fixed text.
Each shot → zoompan clip → concat per scene.
Output: scene_01.mp4..scene_15.mp4 + voiceover file + sync_sheet.csv
"""
import json, os, subprocess, sys, math, gc, re, urllib.request, ssl, hashlib
from pathlib import Path
import numpy as np
import cv2

WIDTH, HEIGHT = 1920, 1080
FPS = 30

_PEXELS_KEY = os.environ.get("PEXELS_API_KEY", "")
_PIXABAY_KEY = os.environ.get("PIXABAY_API_KEY", "")
_USED_URLS = set()
_AI_GEN = None

def _fetch_stock(query):
    ctx = ssl.create_default_context()
    if _PEXELS_KEY:
        try:
            url = f"https://api.pexels.com/v1/search?query={urllib.parse.quote(query)}&per_page=15&orientation=landscape"
            req = urllib.request.Request(url, headers={"Authorization": _PEXELS_KEY, "User-Agent": "Mozilla/5.0 (OpenStudioAI)"})
            resp = json.loads(urllib.request.urlopen(req, context=ctx, timeout=10).read())
            for photo in resp.get("photos", []):
                src = photo.get("src", {}).get("large2x") or photo.get("src", {}).get("large")
                if src and src not in _USED_URLS:
                    _USED_URLS.add(src)
                    arr = np.asarray(bytearray(urllib.request.urlopen(urllib.request.Request(src, headers={"User-Agent": "Mozilla/5.0 (OpenStudioAI)"}), context=ctx, timeout=10).read()), dtype=np.uint8)
                    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
                    if img is not None:
                        return cv2.resize(img, (WIDTH, HEIGHT), interpolation=cv2.INTER_LANCZOS4)
        except: pass
    if _PIXABAY_KEY:
        try:
            url = f"https://pixabay.com/api/?key={_PIXABAY_KEY}&q={urllib.parse.quote(query)}&image_type=photo&orientation=horizontal&per_page=15&safesearch=true"
            data = json.loads(urllib.request.urlopen(url, context=ctx, timeout=10).read())
            for hit in data.get("hits", []):
                src = hit.get("largeImageURL") or hit.get("webformatURL")
                if src and src not in _USED_URLS:
                    _USED_URLS.add(src)
                    arr = np.asarray(bytearray(urllib.request.urlopen(urllib.request.Request(src, headers={"User-Agent": "Mozilla/5.0 (OpenStudioAI)"}), context=ctx, timeout=10).read()), dtype=np.uint8)
                    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
                    if img is not None:
                        return cv2.resize(img, (WIDTH, HEIGHT), interpolation=cv2.INTER_LANCZOS4)
        except: pass
    return None

def _try_ai(prompt):
    global _AI_GEN
    if _AI_GEN is None:
        try:
            from ai_image_generator import AIImageGenerator
            _AI_GEN = AIImageGenerator()
        except:
            _AI_GEN = False
    if _AI_GEN:
        try:
            img = _AI_GEN.generate(prompt, cache_key=f"sc_{hashlib.md5(prompt.encode()).hexdigest()[:16]}", use_llm=False)
            if img is not None:
                return cv2.resize(img, (WIDTH, HEIGHT), interpolation=cv2.INTER_LANCZOS4)
        except: pass
    return None

def _text_wrap(text, max_chars=40):
    words = text.split()
    lines = []
    current = ""
    for w in words:
        if len(current) + len(w) + 1 > max_chars and current:
            lines.append(current)
            current = w
        else:
            current = (current + " " + w).strip()
    if current:
        lines.append(current)
    return lines

def render_shot_frame(shot, text_overlay):
    w, h = WIDTH, HEIGHT
    desc = shot.get("description", "")
    scene_name = shot.get("sceneName", shot.get("scene_name", ""))
    frame = None
    use_stock = (hash(shot.get("id","")+"sf") & 0x7FFFFFFF) % 10 < 6
    if use_stock:
        frame = _fetch_stock(desc[:80] or scene_name)
        if frame is None:
            frame = _try_ai(f"{desc[:120]}, {scene_name}, cinematic")
    else:
        frame = _try_ai(f"{desc[:120]}, {scene_name}, cinematic")
        if frame is None:
            frame = _fetch_stock(desc[:80] or scene_name)
    if frame is None:
        frame = np.ones((h, w, 3), dtype=np.uint8) * 30
    # Vignette
    X, Y = np.meshgrid(np.arange(w), np.arange(h))
    dist = np.sqrt(((X - w/2)/(w/2))**2 + ((Y - h/2)/(h/2))**2)
    vignette = np.clip(1 - 0.25 * (dist ** 1.5), 0, 1)
    for c in range(3):
        frame[:,:,c] = (frame[:,:,c].astype(np.float32) * vignette).astype(np.uint8)
    # Text
    if text_overlay:
        font = cv2.FONT_HERSHEY_SIMPLEX
        font_big = cv2.FONT_HERSHEY_DUPLEX
        lines = _text_wrap(text_overlay, 40)
        title = lines[0] if lines else desc[:60]
        ts = cv2.getTextSize(title, font_big, 0.9, 2)[0]
        tx = (w - ts[0]) // 2
        ty = h - 80
        cv2.rectangle(frame, (0, ty - 55), (w, h), (0, 0, 0, 180), -1)
        cv2.putText(frame, title, (tx, ty - 5), font_big, 0.9, (255, 255, 255), 2)
        for li, line in enumerate(lines[1:4]):
            ls = cv2.getTextSize(line, font, 0.65, 1)[0]
            cv2.putText(frame, line, ((w - ls[0]) // 2, ty + 20 + li * 28), font, 0.65, (200, 200, 220), 1)
    return frame

def create_zoompan_clip(png_path, duration, output_path):
    frames = int(duration * FPS)
    # Gentle Ken Burns: start zoom 1.0, end zoom 1.08
    zoom_rate = 1.002  # per frame
    cmd = [
        "ffmpeg", "-y",
        "-loop", "1", "-i", png_path,
        "-vf", f"zoompan=z='if(lte(on,1),1.0,zoom*{zoom_rate})':d={frames}:s={WIDTH}x{HEIGHT}:fps={FPS}",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "22",
        "-pix_fmt", "yuv420p",
        "-t", f"{duration:.2f}",
        output_path
    ]
    subprocess.run(cmd, check=True, capture_output=True)

def main():
    if len(sys.argv) < 4:
        print("Usage: python scenes_render.py <timeline.json> <script_fixed.json> <output_dir>")
        sys.exit(1)

    timeline_path = sys.argv[1]
    script_path = sys.argv[2]
    output_dir = sys.argv[3]
    os.makedirs(output_dir, exist_ok=True)
    tmp_dir = os.path.join(output_dir, "_tmp")
    os.makedirs(tmp_dir, exist_ok=True)

    timeline = json.loads(Path(timeline_path).read_text('utf-8'))
    script_data = json.loads(Path(script_path).read_text('utf-8'))
    script_sections = script_data.get("sections", [])
    scenes = timeline.get("scenes", [])

    scene_texts = {}
    for i, s in enumerate(script_sections):
        scene_texts[i] = s.get("content", s.get("text", ""))

    raw_total = sum(s.get("duration",0) for s in scenes)
    target_dur = 556.0
    scale = target_dur / max(raw_total, 1)
    print(f"Raw: {raw_total:.0f}s, Target: {target_dur:.0f}s, Scale: {scale:.3f}")

    scene_timings = []

    for si, scene in enumerate(scenes):
        sname = scene.get("name", f"Scene {si+1}")
        shots = scene.get("shots", [])
        text = scene_texts.get(si, script_data.get("fullScript", ""))
        scene_dur = sum(s.get("duration",4.0) for s in shots) * scale
        print(f"\nScene {si+1}: {sname} ({len(shots)} shots, {scene_dur:.1f}s)")

        # Render shot PNGs
        shot_info = []
        for shi, shot in enumerate(shots):
            dur_raw = shot.get("duration", 4.0)
            dur = max(1.0, dur_raw * scale)
            png_path = os.path.join(tmp_dir, f"s{si+1:02d}_sh{shi+1:02d}.png")
            frame = render_shot_frame(shot, text)
            cv2.imwrite(png_path, frame)
            shot_info.append((png_path, dur))
            print(f"  Shot {shi+1}/{len(shots)} ({dur:.1f}s)", end="\r")

        # Create zoompan clip for each shot
        clip_files = []
        for shi, (png_path, dur) in enumerate(shot_info):
            clip_path = os.path.join(tmp_dir, f"s{si+1:02d}_sh{shi+1:02d}.mp4")
            create_zoompan_clip(png_path, dur, clip_path)
            clip_files.append(clip_path)
            print(f"  Zoompan {shi+1}/{len(shots)}", end="\r")

        # Concat all shot clips for this scene
        concat_list = os.path.join(tmp_dir, f"scene_{si+1:02d}.txt")
        with open(concat_list, 'w') as f:
            for clip_path in clip_files:
                f.write(f"file '{os.path.basename(clip_path)}'\n")

        scene_output = os.path.join(output_dir, f"scene_{si+1:02d}.mp4")
        subprocess.run([
            "ffmpeg", "-y", "-f", "concat", "-safe", "0",
            "-i", concat_list,
            "-c", "copy",
            scene_output
        ], check=True, capture_output=True)

        size_mb = os.path.getsize(scene_output) / 1024 / 1024
        print(f"\n  -> scene_{si+1:02d}.mp4 ({size_mb:.1f} MB)")

        scene_timings.append((si+1, sname, scene_dur))

        # Cleanup temp files for this scene
        for png_path, _ in shot_info:
            try: os.remove(png_path)
            except: pass
        for clip_path in clip_files:
            try: os.remove(clip_path)
            except: pass
        try: os.remove(concat_list)
        except: pass
        gc.collect()

    # Copy audio
    audio_src = os.path.join(os.path.dirname(output_dir), "voiceover_fixed.wav")
    if not os.path.exists(audio_src):
        audio_src = os.path.join(output_dir, "..", "voiceover_fixed.wav")
    if os.path.exists(audio_src):
        import shutil
        shutil.copy2(audio_src, os.path.join(output_dir, "voiceover.wav"))
        print(f"\nAudio: voiceover.wav")

    # Sync sheet
    sync_path = os.path.join(output_dir, "_sync_sheet.csv")
    with open(sync_path, 'w', encoding='utf-8') as f:
        f.write("scene,start_sec,end_sec,duration_sec,name\n")
        t = 0.0
        for snum, sname, dur in scene_timings:
            f.write(f"{snum},{t:.1f},{t+dur:.1f},{dur:.1f},{sname}\n")
            t += dur
    print(f"Sync: _sync_sheet.csv")
    print(f"Total: {t:.0f}s ({t/60:.1f} min)")

    # Cleanup tmp
    try: os.rmdir(tmp_dir)
    except: pass

if __name__ == "__main__":
    main()
