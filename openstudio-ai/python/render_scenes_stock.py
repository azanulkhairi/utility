#!/usr/bin/env python3
"""
Render all scenes individually using render_engine.py's cinematic pipeline.
- Forces stock photos (Pexels/Pixabay) for real imagery
- Clean gradient fallback (no emoji)
- Outputs per-scene MP4 files for DaVinci compositing
"""
import sys, os, json, gc, math, glob as glob_mod, copy
import numpy as np
import cv2

sys.path.insert(0, r'D:\Project\openstudio-ai\python')

os.environ["KMP_DUPLICATE_LIB_OK"] = "TRUE"

from moviepy import (
    VideoClip, ImageClip, TextClip, CompositeVideoClip, VideoFileClip,
    AudioFileClip, AudioArrayClip, concatenate_videoclips, vfx, CompositeAudioClip, concatenate_audioclips
)
from moviepy.audio.fx import MultiplyVolume

# ── Paths ──
TIMELINE_PATH = r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\pipeline_1784004870690_suizn\timeline_fixed.json'
PUBLISH_DIR = r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\publish'
PIPELINE_DIR = r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn'
WIDTH, HEIGHT = 1920, 1080
FPS = 30

# ── Import render_engine ──
from render_engine import (
    load_json, generate_fallback_clip, build_shot, apply_camera_motion,
    apply_animated_typography, normalize_colors, apply_vignette, apply_grain,
    generate_ai_concept_clip, _palette, _make_bg, _draw_text_overlay,
    EMOTION_PALETTES, DEFAULT_PALETTE, WIDTH as RE_W, HEIGHT as RE_H,
    _get_ai_image_gen, _AI_CACHE, _AI_USED_URLS, _fetch_pexels_image,
    _fetch_pixabay_image, _build_search_query, load_image_animated, find_asset
)

# ── Monkey-patch: skip AI image gen entirely ──
def _fast_stock_only_clip(shot, size=None, **kwargs):
    """Stock photo only, fast. No AI, no emoji. Clean gradient fallback."""
    if size is None:
        size = (WIDTH, HEIGHT)
    w, h = size
    duration = shot.get("duration", 5.0)
    shot_id = shot.get("id", "")

    # 1. Try stock photos
    query = _build_search_query(shot)
    img = _fetch_pexels_image(query, avoid_urls=_AI_USED_URLS)
    if img is None:
        # Try Pixabay fallback
        img = _fetch_pixabay_image(query, avoid_urls=_AI_USED_URLS)
    
    if img is not None:
        img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        img = cv2.resize(img, size, interpolation=cv2.INTER_LANCZOS4)
        _AI_CACHE[f"ai_concept_{shot_id}"] = img
        print(f"  [Stock] Stock photo for {shot_id}")
        # Ken Burns animation
        orig_h, orig_w = size[1], size[0]
        def ken_frame(t):
            progress = t / max(duration, 0.1)
            scale = 1.0 + 0.06 * progress
            pan_x = int(15 * math.sin(progress * math.pi * 0.5))
            pan_y = int(8 * math.cos(progress * math.pi * 0.3))
            new_w = int(orig_w * scale)
            new_h = int(orig_h * scale)
            resized = cv2.resize(img, (new_w, new_h), interpolation=cv2.INTER_LANCZOS4)
            cx = max(0, min((new_w - orig_w) // 2 + pan_x, new_w - orig_w))
            cy = max(0, min((new_h - orig_h) // 2 + pan_y, new_h - orig_h))
            return resized[cy:cy+orig_h, cx:cx+orig_w]
        return VideoClip(ken_frame, duration=duration)
    
    # 2. Clean gradient fallback (no emoji) with strong temporal variation
    print(f"  [Stock] No stock photo for {shot_id}, using gradient")
    palette = _palette(shot)
    def gradient_frame(t):
        frame = _make_bg(w, h, palette, t * 5, "gradient")
        return frame
    return VideoClip(gradient_frame, duration=duration)

# Replace generate_fallback_clip with our stock-only version
import render_engine
render_engine.generate_fallback_clip = _fast_stock_only_clip

# ── Render scenes individually ──
def render_scenes():
    os.makedirs(PUBLISH_DIR, exist_ok=True)
    
    print(f"Loading timeline: {TIMELINE_PATH}")
    timeline = load_json(TIMELINE_PATH)
    scenes = timeline["scenes"]
    total_scenes = len(scenes)
    
    assets_dir = os.path.join(PIPELINE_DIR, "assets")
    os.makedirs(assets_dir, exist_ok=True)
    
    for si, scene in enumerate(scenes):
        snum = scene.get("sceneNumber", si + 1)
        sname = scene.get("name", f"Scene {snum}")
        dur = scene.get("duration", 0)
        n_shots = len(scene["shots"])
        print(f"\n{'='*60}")
        print(f"Scene {snum}/{total_scenes}: {sname} ({n_shots} shots, {dur:.1f}s)")
        print(f"{'='*60}")
        
        shot_clips = []
        for shi, shot in enumerate(scene["shots"]):
            sid = shot.get("id", shot.get("shotId", f"s{si+1}_sh{shi+1}"))
            print(f"  Shot {shi+1}/{n_shots}: {sid} ({shot.get('duration', 5.0):.1f}s)")
            
            # Build shot clip (uses our monkey-patched generate_fallback_clip)
            clip = build_shot(shot, assets_dir, (WIDTH, HEIGHT))
            shot_clips.append(clip)
            
            # Force garbage collection between shots
            if len(shot_clips) % 5 == 0:
                gc.collect()
        
        if not shot_clips:
            print(f"  WARNING: No clips generated for scene {snum}, skipping")
            continue
        
        # Concatenate shots into scene
        print(f"  Concatenating {len(shot_clips)} shots...")
        scene_video = concatenate_videoclips(shot_clips, method="compose")
        
        # Output scene file
        out_path = os.path.join(PUBLISH_DIR, f"scene_{snum:02d}.mp4")
        print(f"  Writing {out_path}...")
        scene_video.write_videofile(
            out_path,
            fps=FPS,
            codec="libx264",
            preset="fast",
            audio_codec=None,
            ffmpeg_params=["-crf", "20", "-pix_fmt", "yuv420p"],
            logger=None
        )
        
        # Verify
        file_size = os.path.getsize(out_path) / (1024 * 1024)
        print(f"  -> {out_path} ({file_size:.1f} MB)")
        
        # Cleanup
        del scene_video
        for clip in shot_clips:
            del clip
        shot_clips.clear()
        gc.collect()
    
    print(f"\n{'='*60}")
    print(f"All {total_scenes} scenes rendered!")
    print(f"Output directory: {PUBLISH_DIR}")

if __name__ == "__main__":
    render_scenes()
