"""
OpenStudio AI — Direct Render v2 (skip MoviePy composite, PNG + ffmpeg)
Renders each shot as a single frame (PNG) with typography from fixed script,
then concatenates via ffmpeg slideshow. Much faster than MoviePy compose.
"""
import json, os, sys, subprocess, gc, re, math, struct, wave as wav_mod, random, hashlib
from pathlib import Path
import numpy as np
import cv2

WIDTH, HEIGHT = 1920, 1080
FPS = 30

# ── Minimal palette helper ────────────────────────────────────────────
SCENE_PALETTES = {
    "Opening Hook": {"bg": (25, 20, 35), "primary": (220, 190, 140), "accent": (200, 170, 80)},
    "Story": {"bg": (35, 30, 45), "primary": (200, 195, 210), "accent": (180, 150, 60)},
    "Concept": {"bg": (20, 30, 50), "primary": (150, 190, 220), "accent": (100, 180, 200)},
    "Evidence": {"bg": (40, 35, 30), "primary": (210, 180, 150), "accent": (190, 120, 80)},
    "Emotion": {"bg": (45, 25, 35), "primary": (220, 150, 160), "accent": (200, 80, 100)},
    "Reflection": {"bg": (25, 30, 40), "primary": (180, 190, 210), "accent": (120, 150, 200)},
    "Result": {"bg": (30, 40, 30), "primary": (180, 210, 170), "accent": (100, 180, 100)},
}
DEFAULT_PALETTE = {"bg": (30, 30, 40), "primary": (200, 195, 210), "accent": (180, 150, 80)}

def palette(shot, scene_name=""):
    for key in SCENE_PALETTES:
        if key.lower() in scene_name.lower():
            p = SCENE_PALETTES[key]
            return (p["bg"], p["primary"], p["accent"])
    return (DEFAULT_PALETTE["bg"], DEFAULT_PALETTE["primary"], DEFAULT_PALETTE["accent"])

# ── Stock photo helpers ───────────────────────────────────────────────
_PEXELS_KEY = os.environ.get("PEXELS_API_KEY", "")
_PIXABAY_KEY = os.environ.get("PIXABAY_API_KEY", "")
_USED_URLS = set()

def _fetch_stock_photo(query, w=WIDTH, h=HEIGHT):
    import urllib.request, ssl
    ctx = ssl.create_default_context()
    # Try Pexels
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
                        return cv2.resize(img, (w, h), interpolation=cv2.INTER_LANCZOS4)
        except: pass
    # Try Pixabay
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
                        return cv2.resize(img, (w, h), interpolation=cv2.INTER_LANCZOS4)
        except: pass
    return None

# ── AI image helper (sd-turbo) ────────────────────────────────────────
_AI_GEN = None
def _try_ai_image(prompt, w=WIDTH, h=HEIGHT):
    global _AI_GEN
    if _AI_GEN is None:
        try:
            from ai_image_generator import AIImageGenerator
            _AI_GEN = AIImageGenerator()
        except:
            _AI_GEN = False
    if _AI_GEN:
        try:
            img = _AI_GEN.generate(prompt, cache_key=f"render_{hashlib.md5(prompt.encode()).hexdigest()[:16]}", use_llm=False)
            if img is not None:
                return cv2.resize(img, (w, h), interpolation=cv2.INTER_LANCZOS4)
        except: pass
    return None

# ── Procedural frame fallback ─────────────────────────────────────────
def _procedural_frame(shot, t, dur, pal):
    bg, primary, accent = pal
    w, h = WIDTH, HEIGHT
    frame = np.ones((h, w, 3), dtype=np.uint8) * np.array(bg, dtype=np.uint8)
    # slow gradient wave
    for y in range(h):
        blend = 0.03 * math.sin(y * 0.003 + t * 0.2)
        frame[y] = np.clip(frame[y].astype(np.float32) * (1 + blend), 0, 255).astype(np.uint8)
    return frame

# ── Generate one frame for a shot ─────────────────────────────────────
def render_shot_frame(shot, assets_dir, text_overlay):
    """Generate a single 1920x1080 frame for a shot."""
    w, h = WIDTH, HEIGHT
    shot_type = shot.get("assetType", shot.get("asset_type", "real_footage"))
    desc = shot.get("description", "")
    scene_name = shot.get("sceneName", shot.get("scene_name", ""))
    emotion = shot.get("emotion", "neutral")
    pal = palette(shot, scene_name)
    bg, primary, accent = pal

    frame = None

    # Strategy: 60% stock → 40% AI → procedural
    use_stock_first = (hash(shot.get("id", "") + "sf") & 0x7FFFFFFF) % 10 < 6

    if use_stock_first:
        if shot_type in ("real_footage", "ai_video"):
            frame = _fetch_stock_photo(desc[:80] or scene_name)
        if frame is None:
            frame = _try_ai_image(f"{desc[:120]}, {scene_name}, cinematic, 4K")
    else:
        frame = _try_ai_image(f"{desc[:120]}, {scene_name}, cinematic, 4K")
        if frame is None and shot_type in ("real_footage", "ai_video"):
            frame = _fetch_stock_photo(desc[:80] or scene_name)

    # If no stock/AI, render procedural
    if frame is None:
        frame = _procedural_frame(shot, 0, shot.get("duration", 5), pal)

    # Add vignette
    if frame is not None:
        X, Y = np.meshgrid(np.arange(w), np.arange(h))
        dx = (X - w/2) / (w/2)
        dy = (Y - h/2) / (h/2)
        dist = np.sqrt(dx**2 + dy**2)
        vignette = 1 - 0.25 * (dist ** 1.5)
        vignette = np.clip(vignette, 0, 1)
        for c in range(3):
            frame[:,:,c] = (frame[:,:,c].astype(np.float32) * vignette).astype(np.uint8)

    # Add text overlay from fixed script
    if text_overlay and frame is not None:
        font = cv2.FONT_HERSHEY_SIMPLEX
        font_big = cv2.FONT_HERSHEY_DUPLEX

        # Draw title (first line of text or shot description)
        lines = _text_wrap(text_overlay, 35)
        title = lines[0] if lines else desc[:60]
        ts = cv2.getTextSize(title, font_big, 1.0, 2)[0]
        tx = (w - ts[0]) // 2
        ty = h - 80
        # dark bg bar for readability
        cv2.rectangle(frame, (0, ty - 60), (w, h), (0, 0, 0, 180), -1)
        cv2.putText(frame, title, (tx, ty - 10), font_big, 1.0, (255, 255, 255), 2)

        # Subtitle lines
        for li, line in enumerate(lines[1:4]):
            ls = cv2.getTextSize(line, font, 0.7, 1)[0]
            cv2.putText(frame, line, ((w - ls[0]) // 2, ty + 20 + li * 30), font, 0.7, (200, 200, 220), 1)

    return frame

def _text_wrap(text, max_chars=35):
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

# ── Main ──────────────────────────────────────────────────────────────
def main():
    if len(sys.argv) < 4:
        print("Usage: python direct_render.py <timeline.json> <script_fixed.json> <output_dir>")
        sys.exit(1)

    timeline_path = sys.argv[1]
    script_path = sys.argv[2]
    output_dir = sys.argv[3]
    os.makedirs(output_dir, exist_ok=True)

    # Load data
    timeline = json.loads(Path(timeline_path).read_text('utf-8'))
    script_data = json.loads(Path(script_path).read_text('utf-8'))
    script_sections = script_data.get("sections", [])

    # Build text map: scene_index → text content
    scene_texts = {}
    for i, s in enumerate(script_sections):
        text = s.get("content", s.get("text", ""))
        scene_texts[i] = text

    scenes = timeline.get("scenes", [])
    print(f"Scenes: {len(scenes)}, Sections: {len(script_sections)}")

    # Scale durations to target
    target_dur = 556.0  # match audio duration
    raw_total = sum(s.get("duration",0) for s in scenes)
    scale_factor = target_dur / max(raw_total, 1)
    print(f"Raw total: {raw_total:.1f}s, Target: {target_dur:.0f}s, Scale: {scale_factor:.3f}")

    all_clips = []  # list of (image_path, duration) tuples

    for si, scene in enumerate(scenes):
        sname = scene.get("name", f"Scene {si+1}")
        shots = scene.get("shots", [])
        print(f"\nScene {si+1}: {sname} ({len(shots)} shots)")

        # Get text for this scene from script
        text = scene_texts.get(si, "")
        if not text:
            text = script_data.get("fullScript", "")

        # Render each shot
        for shi, shot in enumerate(shots):
            sid = shot.get("id", shot.get("shotId", f"s{si+1}_sh{shi+1}"))
            dur_raw = shot.get("duration", 4.0)
            dur = dur_raw * scale_factor
            print(f"  Shot {shi+1}/{len(shots)}: {sid} ({dur_raw:.1f}s -> {dur:.1f}s)", end="")

            # Generate frame
            frame = render_shot_frame(shot, output_dir, text)

            # Save as PNG
            png_path = os.path.join(output_dir, f"shot_{si:03d}_{shi:03d}.png")
            cv2.imwrite(png_path, frame)
            all_clips.append((png_path, dur))
            print(f" -> {os.path.basename(png_path)}")

            gc.collect()

    # Create ffmpeg concat from images
    print(f"\nConcatenating {len(all_clips)} shots...")
    concat_file = os.path.join(output_dir, "_concat.txt")
    with open(concat_file, "w") as f:
        for img_path, dur in all_clips:
            rel = os.path.basename(img_path)
            f.write(f"file '{rel}'\n")
            f.write(f"duration {dur:.2f}\n")
        # Last frame needs a second reference to set final duration
        if all_clips:
            f.write(f"file '{os.path.basename(all_clips[-1][0])}'\n")

    temp_video = os.path.join(output_dir, "_temp_no_audio.mp4")
    subprocess.run([
        "ffmpeg", "-y", "-f", "concat", "-safe", "0",
        "-i", concat_file,
        "-vf", f"fps={FPS},format=yuv420p",
        "-c:v", "libx264", "-preset", "fast", "-crf", "20",
        "-pix_fmt", "yuv420p",
        temp_video
    ], check=True, capture_output=True)

    # Add audio
    voice_path = os.path.join(os.path.dirname(output_dir), "voiceover_fixed.wav")
    if not os.path.exists(voice_path):
        voice_path = os.path.join(output_dir, "..", "voiceover_fixed.wav")
    if not os.path.exists(voice_path):
        voice_path = os.path.join(output_dir, "voiceover.wav")

    final_output = os.path.join(output_dir, "final_video.mp4")
    if os.path.exists(voice_path):
        print(f"Adding audio: {voice_path}")
        subprocess.run([
            "ffmpeg", "-y", "-i", temp_video, "-i", voice_path,
            "-c:v", "copy", "-c:a", "aac", "-ar", "44100", "-ac", "1",
            "-b:a", "192k", "-map", "0:v:0", "-map", "1:a:0", "-shortest",
            final_output
        ], check=True, capture_output=True)
    else:
        shutil.copy2(temp_video, final_output)
        print("No audio found")

    # Probe
    probe = subprocess.run(['ffprobe', '-v', 'quiet', '-print_format', 'json', '-show_streams', final_output],
                          capture_output=True, text=True)
    info = json.loads(probe.stdout)
    for s in info.get('streams', []):
        ct = s.get('codec_type', '?')
        if ct == 'video':
            print(f"Video: {s['codec_name']} {s.get('width')}x{s.get('height')}")
        elif ct == 'audio':
            print(f"Audio: {s['codec_name']}")

    size_mb = os.path.getsize(final_output) / 1024 / 1024
    print(f"\nDone! {final_output} ({size_mb:.1f} MB)")

    # Cleanup
    os.remove(temp_video)
    os.remove(concat_file)
    for img_path, _ in all_clips:
        try: os.remove(img_path)
        except: pass

if __name__ == "__main__":
    main()
