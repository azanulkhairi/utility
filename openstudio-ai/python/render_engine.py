#!/usr/bin/env python3
"""
OpenStudio AI — Rendering Engine v3.0
Media Compositor: loads assets, composes layers, applies camera/color/typography.
Procedural generation is fallback-only.
"""

import json, os, sys, math, gc, subprocess, shutil, glob as glob_mod, hashlib, struct, wave as wav_mod
from pathlib import Path
import numpy as np
import cv2
os.environ["KMP_DUPLICATE_LIB_OK"] = "TRUE"
from dotenv import load_dotenv
load_dotenv(override=True)
from moviepy import (
    VideoClip, ImageClip, TextClip, CompositeVideoClip, VideoFileClip,
    AudioFileClip, AudioArrayClip, concatenate_videoclips, vfx, CompositeAudioClip, concatenate_audioclips
)
from moviepy.audio.fx import MultiplyVolume
from PIL import Image, ImageDraw, ImageFont

# Import procedural generators from asset_generator.py as deep fallback
try:
    from asset_generator import generate_footage_frame, generate_motion_graphic_frame, SCENE_PALETTES as _ASSET_GEN_PALETTES
    _HAS_ASSET_GEN = True
except Exception as e:
    print(f"[Render] asset_generator import failed: {e}")
    _HAS_ASSET_GEN = False

# Manga image generation / render pipeline (ported from youtube-book-ai, manga-styled)
try:
    from manga_render import make_manga_clip, make_manga_panel_pil
    from manga_image_generator import generate_from_shot as _manga_gen_from_shot
    _HAS_MANGA = True
except Exception as e:
    print(f"[Render] manga pipeline import failed: {e}")
    _HAS_MANGA = False

def _asset_gen_palette(scene_name):
    """Map scene name to asset_generator palette colors."""
    if not _HAS_ASSET_GEN:
        return ((200, 195, 210), (220, 190, 140), (200, 170, 80))
    for key in _ASSET_GEN_PALETTES:
        if key.lower() in scene_name.lower():
            p = _ASSET_GEN_PALETTES[key]
            return (p["bg"], p["primary"], p["accent"])
    p = _ASSET_GEN_PALETTES.get("Opening Hook", {})
    return (p.get("bg", (200, 195, 210)), p.get("primary", (220, 190, 140)), p.get("accent", (200, 170, 80)))

# ── moviepy v2 compatibility shim ──────────────────────────────────────────
if not hasattr(VideoClip, 'make_frame'):
    from functools import wraps
    _original_get_frame = VideoClip.get_frame

    @wraps(_original_get_frame)
    def _patched_get_frame(self, t):
        if hasattr(self, '_frame_func_store') and self._frame_func_store is not None:
            return self._frame_func_store(t)
        return _original_get_frame(self, t)

    VideoClip.get_frame = _patched_get_frame

    @property
    def _make_frame_prop(self):
        if hasattr(self, '_frame_func_store') and self._frame_func_store is not None:
            return self._frame_func_store
        return lambda t: _original_get_frame(self, t)
    VideoClip.make_frame = _make_frame_prop

    def _with_make_frame(self, func):
        new = self.copy()
        if hasattr(new, '_frame_func_store'):
            new._frame_func_store = func
        return new

    VideoClip.with_make_frame = _with_make_frame

    # monkey-patch with_effects to handle lambda placeholders
    _orig_with_effects = VideoClip.with_effects
    def _patched_with_effects(self, effects):
        real_effects = [e for e in effects if not callable(e)]
        if not real_effects:
            return self.copy()
        return _orig_with_effects(self, real_effects)
    VideoClip.with_effects = _patched_with_effects

    def _video_clip_init_patched(self, frame_function=None, is_mask=False, duration=None, has_constant_size=True):
        if frame_function is not None:
            self._frame_func_store = frame_function
        orig_init(self, frame_function=frame_function, is_mask=is_mask, duration=duration, has_constant_size=has_constant_size)

    orig_init = VideoClip.__init__
    VideoClip.__init__ = _video_clip_init_patched

# ── AI Concept Image Generation (via text-to-image + stock API) ────────────

_AI_CACHE = {}
_AI_USED_URLS = set()  # track used image URLs for diversity
_PEXELS_KEY = os.environ.get("PEXELS_API_KEY", "")
_PIXABAY_KEY = os.environ.get("PIXABAY_API_KEY", "")

# Phase 2.1: AI Text-to-Image generation (ComfyUI local / Mock)
_AI_IMAGE_GEN = None
def _get_ai_image_gen():
    global _AI_IMAGE_GEN
    if _AI_IMAGE_GEN is None:
        try:
            from ai_image_generator import AIImageGenerator
            _AI_IMAGE_GEN = AIImageGenerator()
        except Exception:
            _AI_IMAGE_GEN = False  # prevents retry
    return _AI_IMAGE_GEN if _AI_IMAGE_GEN else None

# Phase 2.2: AI Avatar overlay
_AI_AVATAR = None
def _get_ai_avatar():
    global _AI_AVATAR
    if _AI_AVATAR is None:
        try:
            from ai_avatar_service import AIAvatarService
            _AI_AVATAR = AIAvatarService()
        except Exception:
            _AI_AVATAR = False
    return _AI_AVATAR if _AI_AVATAR else None

def _build_search_query(shot):
    """Build a search query from shot metadata for stock image API."""
    desc = shot.get("description", "")
    subject = shot.get("subject", "")
    midground = shot.get("midground", "")
    purpose = shot.get("purpose", "")
    keywords = shot.get("searchKeyword", shot.get("searchKeywords", ""))
    emotion = shot.get("emotion", "neutral")
    visual_style = shot.get("visualStyle", "")
    # Use subtitle text as primary signal — it contains the actual topic
    subtitles = shot.get("subtitles", [])
    subtitle_text = " ".join(s.get("text", "") for s in subtitles) if subtitles else ""
    scene_name = shot.get("sceneName", "")

    import re as _re

    def strip_jargon(text):
        t = _re.sub(
            r'(Wide Shot|Medium Shot|Close Up|Close.?Up|Eye Level|Low Angle|High Angle'
            r'|Worm\'s Eye|Bird\'s Eye|Three-Point Lighting|Dolly|Pan|Tilt|Track|Dolly In|Dolly Out'
            r'|focusing on|to convey|mood|angle|framing|balanced|composition'
            r'|Opening Hook|Body Section|Conclusion|footage |motion graphic )',
            '', text, flags=_re.IGNORECASE
        )
        t = _re.sub(r'\s+', ' ', t).strip().strip(',')
        return t

    # 1. Extract meaningful concepts from subtitle text (strongest signal)
    concepts = strip_jargon(subtitle_text)
    # 2. If concepts too short, try subject/midground
    if len(concepts) < 15:
        concepts = subject or midground or ""
        concepts = strip_jargon(concepts)
    # 3. If still too short, try stripped description
    if len(concepts) < 15:
        concepts = strip_jargon(desc)
    # 4. Try clean keywords
    if len(concepts) < 15:
        concepts = strip_jargon(keywords)
    # 5. Last resort: purpose + scene name
    if len(concepts) < 10:
        concepts = f"{purpose} {scene_name}"

    concepts = concepts.replace("—", "-").replace("'", "").replace("'", "")
    # Truncate to first meaningful 80 chars for search focus
    concepts = concepts.strip()[:80].strip()
    if concepts:
        # Keep only the last complete sentence or phrase within limit
        last_period = concepts.rfind(".")
        if last_period > 15:
            concepts = concepts[:last_period + 1]
        concepts = concepts.strip().rstrip(",")

    # Style keywords
    style_kw = {
        "Macro Cinematic": "macro close-up detail",
        "Physics Simulation": "science laboratory research",
        "Documentary Footage": "documentary real life candid",
        "Infographic": "diagram chart infographic",
        "Stop Motion": "craft handmade physical",
        "Whiteboard Animation": "whiteboard education drawing",
        "Object Demonstration": "product object studio",
        "Minimal Illustration": "minimalist abstract simple",
        "Typography Animation": "typography text design",
        "AI Video": "futuristic digital art concept",
    }
    # Emotion keywords
    emotion_keywords = {
        "curiosity": "mysterious intriguing",
        "wonder": "majestic awe-inspiring beautiful",
        "awe": "epic grand magnificent",
        "anticipation": "dramatic tense building",
        "reverence": "historical dignified sacred",
        "satisfaction": "harmonious balanced pleasing",
        "urgency": "dynamic urgent action",
        "inspiration": "uplifting hopeful motivational",
        "aspiration": "future ambitious visionary",
        "mystery": "enigmatic atmospheric mysterious",
        "focus": "concentrated sharp detailed",
    }

    search_parts = [concepts] if concepts else ["concept art"]
    style_kw_str = style_kw.get(visual_style, "photography")
    search_parts.append(style_kw_str)
    emo_kw = emotion_keywords.get(emotion.lower(), "")
    if emo_kw:
        search_parts.append(emo_kw)
    query = " ".join(p for p in search_parts if p)
    return query[:200]

def _fetch_pexels_image(query, avoid_urls=None):
    """Search Pexels for a relevant image. Returns numpy array or None."""
    import requests as _req
    global _AI_USED_URLS
    avoid = avoid_urls or _AI_USED_URLS
    url = "https://api.pexels.com/v1/search"
    headers = {"Authorization": _PEXELS_KEY, "User-Agent": "Mozilla/5.0 (OpenStudioAI)"}
    params = {"query": query, "per_page": 5, "orientation": "landscape"}
    try:
        resp = _req.get(url, headers=headers, params=params, timeout=15)
        resp.raise_for_status()
        data = resp.json()
        photos = data.get("photos", [])
        # Prefer unseen URLs; fall back to any
        for photo in photos:
            img_url = photo.get("src", {}).get("large2x") or photo.get("src", {}).get("large")
            if img_url and img_url not in avoid:
                img_resp = _req.get(img_url, headers={"User-Agent": "Mozilla/5.0 (OpenStudioAI)"}, timeout=30)
                img_resp.raise_for_status()
                img_bytes = np.frombuffer(img_resp.content, np.uint8)
                img = cv2.imdecode(img_bytes, cv2.IMREAD_COLOR)
                if img is not None:
                    _AI_USED_URLS.add(img_url)
                    print(f"[AI] Pexels: {photo.get('alt', query)}")
                    return img
        # Fallback: use any photo (even if seen)
        if photos:
            photo = photos[0]
            img_url = photo.get("src", {}).get("large2x") or photo.get("src", {}).get("large")
            if img_url:
                img_resp = _req.get(img_url, headers={"User-Agent": "Mozilla/5.0 (OpenStudioAI)"}, timeout=30)
                img_resp.raise_for_status()
                img_bytes = np.frombuffer(img_resp.content, np.uint8)
                img = cv2.imdecode(img_bytes, cv2.IMREAD_COLOR)
                if img is not None:
                    print(f"[AI] Pexels (fallback): {photo.get('alt', query)}")
                    return img
    except Exception as e:
        print(f"[AI] Pexels search failed: {e}")
    return None

def _fetch_pixabay_image(query, avoid_urls=None):
    """Search Pixabay for a relevant image. Returns numpy array or None."""
    import requests as _req
    global _AI_USED_URLS
    avoid = avoid_urls or _AI_USED_URLS
    url = "https://pixabay.com/api/"
    params = {"key": _PIXABAY_KEY, "q": query, "per_page": 5, "image_type": "photo", "orientation": "horizontal"}
    try:
        resp = _req.get(url, params=params, timeout=15)
        resp.raise_for_status()
        data = resp.json()
        hits = data.get("hits", [])
        for hit in hits:
            img_url = hit.get("largeImageURL") or hit.get("webformatURL")
            if img_url and img_url not in avoid:
                img_resp = _req.get(img_url, headers={"User-Agent": "Mozilla/5.0 (OpenStudioAI)"}, timeout=30)
                img_resp.raise_for_status()
                img_bytes = np.frombuffer(img_resp.content, np.uint8)
                img = cv2.imdecode(img_bytes, cv2.IMREAD_COLOR)
                if img is not None:
                    _AI_USED_URLS.add(img_url)
                    print(f"[AI] Pixabay: {hit.get('tags', query)}")
                    return img
        if hits:
            hit = hits[0]
            img_url = hit.get("largeImageURL") or hit.get("webformatURL")
            if img_url:
                img_resp = _req.get(img_url, headers={"User-Agent": "Mozilla/5.0 (OpenStudioAI)"}, timeout=30)
                img_resp.raise_for_status()
                img_bytes = np.frombuffer(img_resp.content, np.uint8)
                img = cv2.imdecode(img_bytes, cv2.IMREAD_COLOR)
                if img is not None:
                    print(f"[AI] Pixabay (fallback): {hit.get('tags', query)}")
                    return img
    except Exception as e:
        print(f"[AI] Pixabay search failed: {e}")
    return None

def load_image_animated_from_array(img_array, duration, size=None):
    """Apply Ken Burns animation to a numpy image array."""
    if size is None:
        size = (WIDTH, HEIGHT)
    if img_array.shape[:2] != (size[1], size[0]):
        img_array = cv2.resize(img_array, size, interpolation=cv2.INTER_LANCZOS4)
    orig_h, orig_w = img_array.shape[:2]
    target_w, target_h = size

    def make_frame(t):
        progress = t / max(duration, 0.1)
        scale = 1.0 + 0.06 * progress
        pan_x = int(15 * math.sin(progress * math.pi * 0.5))
        pan_y = int(8 * math.cos(progress * math.pi * 0.3))
        new_w = int(orig_w * scale)
        new_h = int(orig_h * scale)
        resized = cv2.resize(img_array, (new_w, new_h), interpolation=cv2.INTER_LANCZOS4)
        cx = (new_w - target_w) // 2 + pan_x
        cy = (new_h - target_h) // 2 + pan_y
        cx = max(0, min(cx, new_w - target_w))
        cy = max(0, min(cy, new_h - target_h))
        return resized[cy:cy+target_h, cx:cx+target_w]

    return VideoClip(make_frame, duration=duration)

def generate_ai_concept_clip(shot, size=None):
    """Generate a concept visualization: ~70% stock photos, ~30% AI-generated."""
    if size is None:
        size = (WIDTH, HEIGHT)
    shot_id = shot.get("id", shot.get("shotId", "unknown"))
    duration = shot.get("duration", 5.0)
    cache_key = f"ai_concept_{shot_id}"

    if cache_key in _AI_CACHE:
        img = _AI_CACHE[cache_key]
        print(f"[AI] Using cached concept for {shot_id}")
        return load_image_animated_from_array(img, duration, size)

    query = _build_search_query(shot)
    print(f"[AI] Searching concept for {shot_id}: {query[:100]}...")

    # Deterministic 90/10 split (90% stock photos, 10% AI gen)
    shot_hash = hash(shot_id) & 0x7FFFFFFF
    use_ai_first = (shot_hash % 10) >= 9  # 10% AI, 90% stock

    # Strategy 1: AI text-to-image (only when ComfyUI is available)
    if use_ai_first and os.environ.get("COMFYUI_URL"):
        ai_gen = _get_ai_image_gen()
        if ai_gen:
            try:
                emotion = shot.get("emotion", "")
                style = shot.get("visualStyle", "")
                prompt = query
                if emotion:
                    prompt = f"{query}, {emotion} mood"
                if style:
                    prompt = f"{prompt}, {style} style"
                img = ai_gen.generate(prompt)
                if img is not None:
                    img = cv2.resize(img, size, interpolation=cv2.INTER_LANCZOS4)
                    _AI_CACHE[cache_key] = img
                    print(f"[AI] AI image for {shot_id}")
                    return load_image_animated_from_array(img, duration, size)
            except Exception as e:
                print(f"[AI] AI gen failed: {e}")

    # Strategy 2: Stock photos (70% primary or fallback)
    img = _fetch_pexels_image(query, avoid_urls=_AI_USED_URLS)
    if img is None and _PIXABAY_KEY:
        img = _fetch_pixabay_image(query, avoid_urls=_AI_USED_URLS)

    if img is not None:
        img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        img = cv2.resize(img, size, interpolation=cv2.INTER_LANCZOS4)
        _AI_CACHE[cache_key] = img
        print(f"[AI] Stock photo for {shot_id}")
        return load_image_animated_from_array(img, duration, size)

    # Strategy 3: AI mock as last-resort fallback (any shot)
    ai_gen = _get_ai_image_gen()
    if ai_gen:
        try:
            img = ai_gen.generate(query)
            if img is not None:
                img = cv2.resize(img, size, interpolation=cv2.INTER_LANCZOS4)
                _AI_CACHE[cache_key] = img
                print(f"[AI] AI fallback for {shot_id}")
                return load_image_animated_from_array(img, duration, size)
        except Exception as e:
            print(f"[AI] AI fallback failed: {e}")

    print(f"[AI] No image for {shot_id}, using procedural")
    return None

WIDTH, HEIGHT = 1920, 1080
FPS = 30

# ── Asset Helpers ──────────────────────────────────────────────────────────

def find_asset(shot_id, assets_dir, exts=('.mp4','.mov','.webm','.png','.jpg','.jpeg')):
    """Search assets_dir for a file matching shot_id with any of exts."""
    for ext in exts:
        for p in [Path(assets_dir) / f"{shot_id}{ext}",
                  Path(assets_dir) / f"{shot_id}_main{ext}",
                  Path(assets_dir) / f"{shot_id}_video{ext}"]:
            if p.exists():
                return str(p)
        # Also search subdirs
        for f in Path(assets_dir).rglob(f"{shot_id}*{ext}"):
            return str(f)
    return None

def find_asset_pattern(shot_id, assets_dir, layer=''):
    """Find any asset file for shot, optionally with layer suffix."""
    pattern = f"{shot_id}{layer}.*" if layer else f"{shot_id}.*"
    matches = list(Path(assets_dir).glob(pattern))
    if not matches:
        matches = list(Path(assets_dir).rglob(f"*{shot_id}*{layer}*.*"))
    return str(matches[0]) if matches else None

def load_image_animated(path, duration, size=(WIDTH, HEIGHT)):
    """Load an image and apply subtle Ken Burns animation so it never stays static."""
    img = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if img is None:
        return None
    has_alpha = img.shape[2] == 4 if len(img.shape) > 2 else False
    if has_alpha:
        img_rgb = cv2.cvtColor(img, cv2.COLOR_BGRA2RGB)
        alpha = img[:, :, 3]
    else:
        img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        alpha = None

    orig_h, orig_w = img_rgb.shape[:2]
    target_w, target_h = size

    def make_frame(t):
        progress = t / max(duration, 0.1)
        # Ken Burns: slow zoom from 1.0 to 1.08 + slight pan
        scale = 1.0 + 0.08 * progress
        pan_x = int(20 * math.sin(progress * math.pi * 0.5))
        pan_y = int(10 * math.cos(progress * math.pi * 0.3))

        new_w = int(orig_w * scale)
        new_h = int(orig_h * scale)
        resized = cv2.resize(img_rgb, (new_w, new_h), interpolation=cv2.INTER_LANCZOS4)

        # Center crop with pan
        cx = (new_w - target_w) // 2 + pan_x
        cy = (new_h - target_h) // 2 + pan_y
        cx = max(0, min(cx, new_w - target_w))
        cy = max(0, min(cy, new_h - target_h))
        cropped = resized[cy:cy+target_h, cx:cx+target_w]

        if alpha is not None:
            alpha_resized = cv2.resize(alpha, (new_w, new_h), interpolation=cv2.INTER_LANCZOS4)
            alpha_cropped = alpha_resized[cy:cy+target_h, cx:cx+target_w]
            mask = alpha_cropped.astype(np.float32) / 255.0
            bg = np.ones((target_h, target_w, 3), dtype=np.uint8) * 255
            for c in range(3):
                cropped[:,:,c] = (cropped[:,:,c].astype(np.float32) * mask + bg[:,:,c].astype(np.float32) * (1 - mask)).astype(np.uint8)

        return cropped

    return VideoClip(make_frame, duration=duration)

def load_video_asset(path, duration, size=(WIDTH, HEIGHT)):
    """Load video, resize to fit, handle shorter/longer duration."""
    try:
        clip = VideoFileClip(path)
        if clip.w != size[0] or clip.h != size[1]:
            clip = clip.resized(size)
        if clip.duration < duration:
            clip = clip.with_duration(duration)
        elif clip.duration > duration:
            clip = clip.subclipped(0, duration)
        return clip
    except Exception as e:
        print(f"[Asset] Failed to load video {path}: {e}")
        return None

# ── Layer System ────────────────────────────────────────────────────────────

LAYER_NAMES = ['background', 'video', 'image', 'overlay', 'typography', 'effects', 'particle', 'light', 'foreground']

def compose_shot_layers(shot, assets_dir, size=(WIDTH, HEIGHT)):
    """Build a CompositeVideoClip from all available asset layers."""
    shot_id = shot.get("id", shot.get("shotId", ""))
    duration = shot.get("duration", 5.0)
    layers = []
    z_index = 0

    # 1. Background layer — only image overlays, skip MP4 procedural assets
    bg_asset = find_asset(f"{shot_id}_bg", assets_dir) or find_asset_pattern(shot_id, assets_dir, '_bg')
    if bg_asset and not bg_asset.endswith(('.mp4','.mov','.webm')):
        bg_clip = load_image_animated(bg_asset, duration, size)
        if bg_clip:
            layers.append(bg_clip.with_position((0,0)).with_duration(duration))

    # 2. Main video layer — only load IMAGE overlays (PNG/JPG), skip MP4 from asset_generator
    main_asset = find_asset(shot_id, assets_dir) or find_asset_pattern(shot_id, assets_dir, '_main')
    if main_asset and not main_asset.endswith(('.mp4','.mov','.webm')):
        main_clip = load_image_animated(main_asset, duration, size)
        if main_clip:
            pos = _get_layer_position(shot, 'main', size)
            layers.append(main_clip.with_position(pos).with_duration(duration))

    # 3. Overlay / foreground PNG layers (transparent)
    overlay_asset = find_asset_pattern(shot_id, assets_dir, '_overlay') or find_asset_pattern(shot_id, assets_dir, '_fg')
    if overlay_asset:
        ol_clip = load_image_animated(overlay_asset, duration, size)
        if ol_clip:
            layers.append(ol_clip.with_position((0,0)).with_duration(duration))

    # 4. Particle / light effect layers
    for layer_name in ['_particles', '_light', '_fx']:
        fx_asset = find_asset_pattern(shot_id, assets_dir, layer_name)
        if fx_asset:
            is_vid = fx_asset.endswith(('.mp4','.mov','.webm'))
            fx_clip = load_video_asset(fx_asset, duration, size) if is_vid else load_image_animated(fx_asset, duration, size)
            if fx_clip:
                layers.append(fx_clip.with_position((0,0)).with_duration(duration))

    return CompositeVideoClip(layers, size=size) if layers else None

def _get_layer_position(shot, layer_type, size):
    """Determine position based on shot composition data."""
    comp = shot.get("composition", ["centered"])
    if isinstance(comp, list):
        comp = comp[0] if comp else "centered"
    if comp == "rule_of_thirds":
        return (size[0] * 0.3, size[1] * 0.2)
    elif comp == "leading_lines":
        return (size[0] * 0.1, size[1] * 0.3)
    elif comp == "split_screen":
        return (size[0] * 0.05, size[1] * 0.1) if layer_type == 'main' else (size[0] * 0.55, size[1] * 0.1)
    elif comp == "frame_within_frame":
        return (size[0] * 0.15, size[1] * 0.15)
    return ("center", "center")

# ── Procedural Fallback ────────────────────────────────────────────────────

EMOTION_PALETTES = {
    "satisfaction":      ((240, 235, 220), (220, 200, 170), (200, 160, 100)),
    "curiosity":         ((235, 240, 245), (200, 215, 235), (100, 170, 220)),
    "surprise":          ((250, 235, 225), (240, 200, 180), (240, 180, 80)),
    "inspiration":       ((230, 245, 235), (190, 220, 200), (120, 200, 160)),
    "clarity":           ((240, 245, 250), (210, 225, 240), (130, 190, 230)),
    "anticipation":      ((245, 240, 230), (225, 210, 185), (200, 170, 100)),
    "neutral":           ((245, 245, 245), (225, 225, 225), (180, 180, 180)),
}
DEFAULT_PALETTE = ((245, 245, 245), (225, 225, 225), (180, 180, 180))

def _palette(shot):
    em = shot.get("emotion", "neutral")
    return EMOTION_PALETTES.get(em, DEFAULT_PALETTE)

def _text_lines(text, max_chars=40):
    words = text.split()
    lines, cur = [], ""
    for w in words:
        if len(cur) + len(w) + 1 <= max_chars:
            cur += " " + w if cur else w
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines

# ── Visual Metaphor Engine ──────────────────────────────────────────────────
# Topic-aware character & object animation using emoji-based scenes.

_EMOJI_FONT_PATH = "C:/Windows/Fonts/seguiemj.ttf"
_EMOJI_FONT_CACHE = {}

def _get_emoji_font(size=100):
    key = str(size)
    if key not in _EMOJI_FONT_CACHE:
        try:
            _EMOJI_FONT_CACHE[key] = ImageFont.truetype(_EMOJI_FONT_PATH, size)
        except:
            _EMOJI_FONT_CACHE[key] = None
    return _EMOJI_FONT_CACHE[key]

def _render_emoji(emoji_char, size=120):
    """Render emoji to numpy RGBA array using PIL."""
    font = _get_emoji_font(size)
    if font is None:
        return None
    canvas_size = size * 2
    img = Image.new('RGBA', (canvas_size, canvas_size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    try:
        bbox = draw.textbbox((0, 0), emoji_char, font=font)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        x = (canvas_size - tw) // 2
        y = (canvas_size - th) // 2
        draw.text((x, y), emoji_char, font=font, embedded_color=True)
        arr = np.array(img)
        return arr
    except:
        return None

def _overlay_emoji(frame, emoji_char, cx, cy, target_size=100):
    """Blit an emoji onto an RGB frame at center position (cx, cy)."""
    arr = _render_emoji(emoji_char, target_size)
    if arr is None:
        return
    h, w = frame.shape[:2]
    eh, ew = arr.shape[:2]
    x1 = max(0, cx - ew // 2)
    y1 = max(0, cy - eh // 2)
    x2 = min(w, x1 + ew)
    y2 = min(h, y1 + eh)
    if x2 <= x1 or y2 <= y1:
        return
    overlay = arr[:y2-y1, :x2-x1]
    alpha = overlay[:, :, 3].astype(np.float32) / 255.0
    for c in range(3):
        frame[y1:y2, x1:x2, c] = (
            frame[y1:y2, x1:x2, c].astype(np.float32) * (1 - alpha) +
            overlay[:, :, c].astype(np.float32) * alpha
        ).astype(np.uint8)

# ── Visual Metaphor Library ────────────────────────────────────────────────

VISUAL_METAPHORS = [
    {
        "id": "think",
        "keywords": ["think", "thought", "mind", "brain", "kognitif", "pikir", "berpikir", "otak", "mental", "reason", "logika", "sadar", "bawah sadar", "subconscious", "conscious", "neuron", "synapse"],
        "primary": "🧠", "secondary": "⚙️", "tertiary": "💡",
        "animation": "brain_gears", "label": "Mind & Thinking",
    },
    {
        "id": "grow",
        "keywords": ["grow", "growth", "develop", "habit", "kebiasaan", "tumbuh", "berkembang", "increase", "progress", "maju", "improve", "upgrade", "tingkatkan", "akar", "root", "seed", "bibit"],
        "primary": "🌱", "secondary": "🌿", "tertiary": "🌳",
        "animation": "plant_growth", "label": "Growth & Development",
    },
    {
        "id": "system",
        "keywords": ["system", "process", "struktur", "organisasi", "machine", "mesin", "engine", "mekanisme", "mechanism", "framework", "pola", "pattern", "siklus", "cycle", "flow", "alur", "rantai", "chain"],
        "primary": "⚙️", "secondary": "🔧", "tertiary": "🏗️",
        "animation": "machinery", "label": "System & Process",
    },
    {
        "id": "human",
        "keywords": ["human", "person", "people", "manusia", "orang", "individu", "seseorang", "character", "tokoh", "pribadi", "sosok", "figure", "masyarakat", "community"],
        "primary": "🧑", "secondary": "👥", "tertiary": "👤",
        "animation": "character_action", "label": "Human & People",
    },
    {
        "id": "time",
        "keywords": ["time", "waktu", "clock", "jam", "moment", "saat", "periode", "period", "duration", "lama", "cepat", "hari", "day", "minggu", "week", "bulan", "month", "tahun", "year"],
        "primary": "⏰", "secondary": "⌛", "tertiary": "📅",
        "animation": "clock_tick", "label": "Time & Duration",
    },
    {
        "id": "build",
        "keywords": ["build", "bangun", "create", "buat", "construction", "konstruksi", "develop", "kembangkan", "foundation", "dasar", "pondasi", "architect", "arsitek", "design", "rancang"],
        "primary": "🏗️", "secondary": "🏢", "tertiary": "🔨",
        "animation": "construction", "label": "Building & Creation",
    },
    {
        "id": "nature",
        "keywords": ["nature", "alam", "environment", "lingkungan", "forest", "hutan", "tree", "pohon", "mountain", "gunung", "river", "sungai", "laut", "sea", "ocean", "langit", "sky"],
        "primary": "🌳", "secondary": "⛰️", "tertiary": "🌊",
        "animation": "nature_scene", "label": "Nature & Environment",
    },
    {
        "id": "money",
        "keywords": ["money", "uang", "wealth", "kekayaan", "invest", "investasi", "finance", "keuangan", "economy", "ekonomi", "value", "nilai", "capital", "modal", "profit", "untung", "income", "pendapatan"],
        "primary": "💰", "secondary": "📈", "tertiary": "🏦",
        "animation": "money_growth", "label": "Money & Finance",
    },
    {
        "id": "success",
        "keywords": ["success", "sukses", "achieve", "capai", "goal", "tujuan", "target", "win", "menang", "victory", "kemenangan", "star", "bintang", "prestasi", "achievement", "puncak", "peak"],
        "primary": "⭐", "secondary": "🏆", "tertiary": "🚀",
        "animation": "success_rise", "label": "Success & Achievement",
    },
    {
        "id": "learn",
        "keywords": ["learn", "belajar", "study", "knowledge", "pengetahuan", "book", "buku", "educat", "pendidikan", "school", "sekolah", "ilmu", "science", "research", "riset", "baca", "read"],
        "primary": "📚", "secondary": "🎓", "tertiary": "💡",
        "animation": "learning", "label": "Learning & Knowledge",
    },
    {
        "id": "idea",
        "keywords": ["idea", "gagasan", "creative", "kreatif", "inovasi", "innovation", "solution", "solusi", "inspirasi", "inspiration", "discover", "temukan", "baru", "new", "terobosan", "breakthrough"],
        "primary": "💡", "secondary": "✨", "tertiary": "🌟",
        "animation": "lightbulb", "label": "Ideas & Innovation",
    },
    {
        "id": "strength",
        "keywords": ["strength", "kekuatan", "power", "daya", "energy", "energi", "will", "kemauan", "discipline", "disiplin", "struggle", "perjuangan", "fight", "lawan", "tahan", "endure", "gigih", "persistent"],
        "primary": "💪", "secondary": "🛡️", "tertiary": "🔥",
        "animation": "strength_power", "label": "Strength & Power",
    },
    {
        "id": "change",
        "keywords": ["change", "ubah", "transform", "transformation", "transisi", "transition", "shift", "pergeseran", "evolusi", "evolution", "revolusi", "revolution", "berubah", "metamorfosis", "metamorphosis"],
        "primary": "🔄", "secondary": "🦋", "tertiary": "🌋",
        "animation": "transformation", "label": "Change & Transformation",
    },
    {
        "id": "world",
        "keywords": ["world", "dunia", "global", "planet", "bumi", "earth", "international", "internasional", "universe", "universal", "space", "ruang", "angkasa", "cosmic", "kosmik"],
        "primary": "🌍", "secondary": "🌏", "tertiary": "🌎",
        "animation": "world_globe", "label": "World & Global",
    },
    {
        "id": "health",
        "keywords": ["health", "sehat", "kesehatan", "exercise", "olahraga", "heart", "jantung", "body", "tubuh", "fitness", "diet", "makan", "nutrition", "gizi", "obat", "medicine", "dokter", "doctor"],
        "primary": "❤️", "secondary": "🏃", "tertiary": "💪",
        "animation": "health_fitness", "label": "Health & Fitness",
    },
    {
        "id": "animal",
        "keywords": ["animal", "hewan", "horse", "kuda", "bird", "burung", "fish", "ikan", "cat", "kucing", "dog", "anjing", "lion", "singa", "elephant", "gajah", "species", "spesies"],
        "primary": "🦁", "secondary": "🦅", "tertiary": "🐟",
        "animation": "animal_action", "label": "Animals",
    },
    {
        "id": "fire",
        "keywords": ["fire", "api", "passion", "gairah", "semangat", "spirit", "burn", "bakar", "menyala", "berkobar", "gelora", "drive", "dorongan"],
        "primary": "🔥", "secondary": "✨", "tertiary": "💫",
        "animation": "fire_spark", "label": "Passion & Spirit",
    },
    {
        "id": "tool",
        "keywords": ["tool", "alat", "method", "metode", "teknik", "technique", "strategy", "strategi", "cara", "approach", "pendekatan", "pedoman", "guideline"],
        "primary": "🔧", "secondary": "🛠️", "tertiary": "📐",
        "animation": "tools_method", "label": "Tools & Methods",
    },
]

def _detect_metaphor(shot):
    """Score all metaphors against shot text, return best match (or default)."""
    text = ""
    for sub in shot.get("subtitles", []):
        text += " " + sub.get("text", "")
    text += " " + shot.get("description", "")
    text += " " + shot.get("searchKeyword", "")
    text += " " + shot.get("sceneName", "")
    text_lower = text.lower()
    best_score = 0
    best = VISUAL_METAPHORS[0]
    for m in VISUAL_METAPHORS:
        score = 0
        for kw in m["keywords"]:
            if kw in text_lower:
                score += 1
                if f" {kw} " in f" {text_lower} ":
                    score += 2
        if score > best_score:
            best_score = score
            best = m
    return best

# ── Scene Backgrounds ─────────────────────────────────────────────────────

def _make_bg(w, h, palette, t=0, pattern="gradient"):
    """Create a background frame with optional pattern."""
    bg_color, mid_color, accent = palette
    frame = np.ones((h, w, 3), dtype=np.uint8) * np.array(bg_color, dtype=np.uint8)
    if pattern == "gradient":
        for y in range(h):
            blend = 0.08 * math.sin(y * 0.003 + t * 0.1)
            frame[y] = np.clip(frame[y].astype(np.float32) * (1 + blend), 0, 255).astype(np.uint8)
    elif pattern == "radial":
        cy, cx = h // 2, w // 2
        Y, X = np.mgrid[0:h, 0:w]
        dist = np.sqrt((X - cx)**2 + (Y - cy)**2) / (max(w, h) * 0.6)
        for c in range(3):
            frame[:,:,c] = np.clip(frame[:,:,c].astype(np.float32) * (1 - dist * 0.3), 0, 255).astype(np.uint8)
    elif pattern == "horizontal_bands":
        band_h = h // 6
        for i in range(6):
            alpha = 0.02 * math.sin(i * 2.1 + t * 0.3)
            y_start = i * band_h
            c = tuple(int(v * (1 + alpha)) for v in bg_color)
            frame[y_start:y_start + band_h] = np.clip(np.array(c, dtype=np.float32), 0, 255).astype(np.uint8)
    return frame

def _draw_particles(frame, t, w, h, palette, count=20, seed=42):
    """Draw floating particles across the frame."""
    rng = __import__("random").Random(seed)
    bg_color, mid_color, accent = palette
    for i in range(count):
        px = int((i * 137.5 + t * 25 * (0.5 + 0.5 * math.sin(i * 1.3))) % w)
        py = int((i * 97.3 + t * 12 * (0.5 + 0.5 * math.cos(i * 0.7))) % h)
        pr = 2 + int(3 * abs(math.sin(i * 4.1 + t * 0.5)))
        col = tuple(int(c * (0.4 + 0.3 * abs(math.sin(i * 2.3 + t * 0.5)))) for c in accent)
        cv2.circle(frame, (px, py), pr, col, -1)

def _draw_text_overlay(frame, text, w, h):
    """Draw subtitle text at bottom center with pill background."""
    if not text:
        return
    font = cv2.FONT_HERSHEY_SIMPLEX
    # Word wrap
    max_width = w - 200
    lines = []
    current = ""
    for word in text.split():
        test = current + " " + word if current else word
        ts = cv2.getTextSize(test, font, 0.9, 2)[0]
        if ts[0] > max_width and current:
            lines.append(current)
            current = word
        else:
            current = test
    if current:
        lines.append(current)
    # Draw lines from bottom up
    line_height = 40
    start_y = h - 40 - (len(lines) - 1) * line_height
    for li, line in enumerate(lines):
        ts = cv2.getTextSize(line, font, 0.9, 2)[0]
        tx = (w - ts[0]) // 2
        ty = start_y + li * line_height
        pad = 12
        cv2.rectangle(frame, (tx - pad, ty - ts[1] - pad), (tx + ts[0] + pad, ty + pad), (0, 0, 0), -1)
        cv2.rectangle(frame, (tx - pad, ty - ts[1] - pad), (tx + ts[0] + pad, ty + pad), (60, 60, 60), 1)
        cv2.putText(frame, line, (tx, ty), font, 0.9, (255, 255, 255), 2)

# ── Stick Figure Animation System ──────────────────────────────────────────

# Segment lengths as multiples of scale
_SF = {
    "head_r": 0.7, "neck": 0.3, "torso": 2.2,
    "shoulder_half": 1.2, "u_arm": 1.3, "f_arm": 1.2,
    "u_leg": 1.5, "l_leg": 1.5,
}

def _draw_limb(frame, x1, y1, length, angle, color, thickness):
    x2 = x1 + length * math.sin(angle)
    y2 = y1 + length * math.cos(angle)
    cv2.line(frame, (int(x1), int(y1)), (int(x2), int(y2)), color, thickness)
    return x2, y2

def _draw_stick_figure(frame, cx, cy, s, pose, color, thickness=3):
    """Draw a stick figure facing RIGHT with given pose angles."""
    h_r = _SF["head_r"] * s
    neck_len = _SF["neck"] * s
    torso_len = _SF["torso"] * s
    sh_half = _SF["shoulder_half"] * s
    ua = _SF["u_arm"] * s
    fa = _SF["f_arm"] * s
    ul = _SF["u_leg"] * s
    ll = _SF["l_leg"] * s

    lean = pose.get("body_lean", 0)
    head_tilt = pose.get("head_tilt", 0)

    # Shoulder & hip centers
    sh_x = cx + torso_len * 0.5 * math.sin(lean)
    sh_y = cy - torso_len * 0.5 * math.cos(lean)
    hp_x = cx - torso_len * 0.5 * math.sin(lean)
    hp_y = cy + torso_len * 0.5 * math.cos(lean)

    # Body line
    cv2.line(frame, (int(sh_x), int(sh_y)), (int(hp_x), int(hp_y)), color, thickness)

    # Head
    head_x = sh_x + (neck_len + h_r * 0.5) * math.sin(lean + head_tilt)
    head_y = sh_y - (neck_len + h_r * 0.5) * math.cos(lean + head_tilt)
    cv2.circle(frame, (int(head_x), int(head_y)), int(h_r), color, thickness)

    # Shoulders
    perp_angle = lean + math.pi * 0.5
    ls_x = sh_x + sh_half * math.cos(perp_angle)
    ls_y = sh_y - sh_half * math.sin(perp_angle)
    rs_x = sh_x - sh_half * math.cos(perp_angle)
    rs_y = sh_y + sh_half * math.sin(perp_angle)
    cv2.line(frame, (int(ls_x), int(ls_y)), (int(rs_x), int(rs_y)), color, thickness)

    # Left arm (back)
    ax, ay = _draw_limb(frame, ls_x, ls_y, ua, pose.get("l_shoulder", 0) + lean, color, thickness)
    _draw_limb(frame, ax, ay, fa, pose.get("l_shoulder", 0) + pose.get("l_elbow", 0) + lean, color, thickness)

    # Right arm (front)
    ax, ay = _draw_limb(frame, rs_x, rs_y, ua, pose.get("r_shoulder", 0) + lean, (color[0]//2, color[1]//2, color[2]//2), thickness)
    _draw_limb(frame, ax, ay, fa, pose.get("r_shoulder", 0) + pose.get("r_elbow", 0) + lean, (color[0]//2, color[1]//2, color[2]//2), thickness)

    # Left leg (back)
    lx, ly = _draw_limb(frame, hp_x, hp_y, ul, pose.get("l_hip", 0) + lean, color, thickness)
    _draw_limb(frame, lx, ly, ll, pose.get("l_hip", 0) + pose.get("l_knee", 0) + lean, color, thickness)

    # Right leg (front)
    rx, ry = _draw_limb(frame, hp_x, hp_y, ul, pose.get("r_hip", 0) + lean, (color[0]//2, color[1]//2, color[2]//2), thickness)
    _draw_limb(frame, rx, ry, ll, pose.get("r_hip", 0) + pose.get("r_knee", 0) + lean, (color[0]//2, color[1]//2, color[2]//2), thickness)

def _lerp_pose(a, b, t):
    """Linearly interpolate between two poses."""
    keys = ["head_tilt", "body_lean", "l_shoulder", "l_elbow", "r_shoulder", "r_elbow", "l_hip", "l_knee", "r_hip", "r_knee"]
    return {k: a.get(k, 0) * (1 - t) + b.get(k, 0) * t for k in keys}

# Pose library — all angles in radians, positive = forward (right), negative = backward (left)
_STAND = {"head_tilt": 0, "body_lean": 0, "l_shoulder": 0, "l_elbow": 0, "r_shoulder": 0, "r_elbow": 0, "l_hip": 0, "l_knee": 0, "r_hip": 0, "r_knee": 0}
_THINK_A = {"head_tilt": 0.2, "body_lean": 0.05, "l_shoulder": -0.2, "l_elbow": 0.3, "r_shoulder": 0.5, "r_elbow": -1.0, "l_hip": 0, "l_knee": 0, "r_hip": 0, "r_knee": 0}
_THINK_B = {"head_tilt": -0.1, "body_lean": -0.05, "l_shoulder": -0.3, "l_elbow": 0.5, "r_shoulder": 0.6, "r_elbow": -0.8, "l_hip": 0, "l_knee": 0, "r_hip": -0.2, "r_knee": 0.2}
_RUN_R = {"head_tilt": 0, "body_lean": 0.4, "l_shoulder": -1.2, "l_elbow": -0.5, "r_shoulder": 1.0, "r_elbow": 0.3, "l_hip": 1.0, "l_knee": -0.8, "r_hip": -0.6, "r_knee": 0.3}
_RUN_L = {"head_tilt": 0, "body_lean": 0.4, "l_shoulder": 1.0, "l_elbow": 0.3, "r_shoulder": -1.2, "r_elbow": -0.5, "l_hip": -0.6, "l_knee": 0.3, "r_hip": 1.0, "r_knee": -0.8}
_WALK_R = {"head_tilt": 0, "body_lean": 0.1, "l_shoulder": -0.5, "l_elbow": -0.2, "r_shoulder": 0.4, "r_elbow": 0.2, "l_hip": 0.5, "l_knee": -0.4, "r_hip": -0.3, "r_knee": 0.2}
_WALK_L = {"head_tilt": 0, "body_lean": 0.1, "l_shoulder": 0.4, "l_elbow": 0.2, "r_shoulder": -0.5, "r_elbow": -0.2, "l_hip": -0.3, "l_knee": 0.2, "r_hip": 0.5, "r_knee": -0.4}
_JUMP_A = {"head_tilt": 0, "body_lean": 0, "l_shoulder": -2.5, "l_elbow": -0.3, "r_shoulder": 2.5, "r_elbow": 0.3, "l_hip": -0.8, "l_knee": 0.5, "r_hip": 0.8, "r_knee": -0.5}
_JUMP_B = {"head_tilt": 0, "body_lean": 0, "l_shoulder": -2.5, "l_elbow": 0.3, "r_shoulder": 2.5, "r_elbow": -0.3, "l_hip": -0.5, "l_knee": 0.3, "r_hip": 0.5, "r_knee": -0.3}
_SIT = {"head_tilt": 0, "body_lean": 0.15, "l_shoulder": 0.2, "l_elbow": 0.3, "r_shoulder": 0.2, "r_elbow": 0.5, "l_hip": -1.5, "l_knee": 1.2, "r_hip": -1.5, "r_knee": 1.2}
_PRESENT_A = {"head_tilt": 0, "body_lean": 0.1, "l_shoulder": -0.3, "l_elbow": 0.2, "r_shoulder": 0.8, "r_elbow": -0.5, "l_hip": 0, "l_knee": 0, "r_hip": 0, "r_knee": 0}
_PRESENT_B = {"head_tilt": 0.1, "body_lean": 0, "l_shoulder": -0.5, "l_elbow": 0.5, "r_shoulder": 1.2, "r_elbow": -0.3, "l_hip": 0, "l_knee": 0, "r_hip": -0.1, "r_knee": 0.1}
# New poses
_CELEBRATE_A = {"head_tilt": 0.3, "body_lean": -0.1, "l_shoulder": -2.0, "l_elbow": 0.5, "r_shoulder": 2.0, "r_elbow": -0.5, "l_hip": 0, "l_knee": 0, "r_hip": 0, "r_knee": 0}
_CELEBRATE_B = {"head_tilt": -0.2, "body_lean": 0.1, "l_shoulder": 2.0, "l_elbow": -0.5, "r_shoulder": -2.0, "r_elbow": 0.5, "l_hip": 0.2, "l_knee": -0.2, "r_hip": -0.2, "r_knee": 0.2}
_POINT_A = {"head_tilt": 0.1, "body_lean": 0.15, "l_shoulder": -0.5, "l_elbow": 0.3, "r_shoulder": 1.2, "r_elbow": -1.5, "l_hip": 0, "l_knee": 0, "r_hip": 0, "r_knee": 0}
_POINT_B = {"head_tilt": -0.1, "body_lean": -0.05, "l_shoulder": -0.3, "l_elbow": 0.5, "r_shoulder": 1.5, "r_elbow": -1.2, "l_hip": 0, "l_knee": 0, "r_hip": 0.1, "r_knee": -0.1}
_SHRUG_A = {"head_tilt": 0, "body_lean": 0, "l_shoulder": 0.8, "l_elbow": 0.6, "r_shoulder": -0.8, "r_elbow": -0.6, "l_hip": 0, "l_knee": 0, "r_hip": 0, "r_knee": 0}
_SHRUG_B = {"head_tilt": 0.1, "body_lean": 0, "l_shoulder": 1.0, "l_elbow": 0.3, "r_shoulder": -1.0, "r_elbow": -0.3, "l_hip": 0, "l_knee": 0, "r_hip": 0, "r_knee": 0}
_WRITE_A = {"head_tilt": 0.2, "body_lean": 0.2, "l_shoulder": 0.5, "l_elbow": 0.8, "r_shoulder": -0.8, "r_elbow": 1.0, "l_hip": 0, "l_knee": 0, "r_hip": 0.3, "r_knee": -0.2}
_WRITE_B = {"head_tilt": 0.1, "body_lean": 0.15, "l_shoulder": 0.3, "l_elbow": 0.6, "r_shoulder": -0.6, "r_elbow": 0.8, "l_hip": 0, "l_knee": 0, "r_hip": 0.2, "r_knee": -0.1}
_LISTEN_A = {"head_tilt": 0.2, "body_lean": 0.1, "l_shoulder": -0.3, "l_elbow": 0.4, "r_shoulder": 0.3, "r_elbow": 0.5, "l_hip": 0, "l_knee": 0, "r_hip": 0, "r_knee": 0}
_LISTEN_B = {"head_tilt": -0.1, "body_lean": 0, "l_shoulder": -0.5, "l_elbow": 0.6, "r_shoulder": 0.5, "r_elbow": 0.3, "l_hip": 0, "l_knee": 0, "r_hip": 0, "r_knee": 0}
_TALK_A = {"head_tilt": 0.1, "body_lean": 0.05, "l_shoulder": -0.4, "l_elbow": 0.3, "r_shoulder": 0.6, "r_elbow": -0.4, "l_hip": 0, "l_knee": 0, "r_hip": 0, "r_knee": 0}
_TALK_B = {"head_tilt": -0.1, "body_lean": -0.05, "l_shoulder": -0.6, "l_elbow": 0.5, "r_shoulder": 0.8, "r_elbow": -0.6, "l_hip": 0, "l_knee": 0, "r_hip": 0, "r_knee": 0}

def _get_pose(action, progress):
    """Return interpolated pose for given action at progress [0..1]."""
    cycles = 4
    if action == "standing":
        return _STAND
    elif action == "thinking":
        sway = 0.5 + 0.5 * math.sin(progress * math.pi * 2 * 0.5)
        return _lerp_pose(_THINK_A, _THINK_B, sway)
    elif action == "running":
        phase = (progress * cycles) % 1.0
        return _lerp_pose(_RUN_L, _RUN_R, phase)
    elif action == "walking":
        phase = (progress * cycles * 0.5) % 1.0
        return _lerp_pose(_WALK_L, _WALK_R, phase)
    elif action == "jumping":
        phase = (progress * cycles * 0.3) % 1.0
        return _lerp_pose(_JUMP_A, _JUMP_B, phase)
    elif action == "sitting":
        return _SIT
    elif action == "presenting":
        gesture = 0.5 + 0.5 * math.sin(progress * math.pi * 2 * 0.3)
        return _lerp_pose(_PRESENT_A, _PRESENT_B, gesture)
    elif action == "celebrating":
        phase = (progress * cycles * 0.3) % 1.0
        return _lerp_pose(_CELEBRATE_A, _CELEBRATE_B, phase)
    elif action == "pointing":
        gesture = 0.5 + 0.5 * math.sin(progress * math.pi * 2 * 0.4)
        return _lerp_pose(_POINT_A, _POINT_B, gesture)
    elif action == "shrugging":
        gesture = 0.5 + 0.5 * math.sin(progress * math.pi * 2 * 0.3)
        return _lerp_pose(_SHRUG_A, _SHRUG_B, gesture)
    elif action == "writing":
        gesture = 0.5 + 0.5 * math.sin(progress * math.pi * 2 * 0.2)
        return _lerp_pose(_WRITE_A, _WRITE_B, gesture)
    elif action == "listening":
        gesture = 0.5 + 0.5 * math.sin(progress * math.pi * 2 * 0.3)
        return _lerp_pose(_LISTEN_A, _LISTEN_B, gesture)
    elif action == "talking":
        gesture = 0.5 + 0.5 * math.sin(progress * math.pi * 2 * 0.6)
        return _lerp_pose(_TALK_A, _TALK_B, gesture)
    return _STAND

def _animate_stick_scene(t, duration, w, h, palette, metaphor, text, action="thinking"):
    """Full scene with stick figure character performing an action."""
    frame = _make_bg(w, h, palette, t, "gradient")
    _draw_particles(frame, t, w, h, palette, 10)
    progress = t / max(duration, 0.1)
    s = 60

    # Ground line
    ground_y = h - 80
    cv2.line(frame, (100, ground_y), (w - 100, ground_y),
             tuple(int(c * 0.4) for c in palette[1]), 2)

    # Floating thought/action indicator
    if action == "thinking":
        thought_bubble = "..." if int(t * 2) % 3 == 0 else ("?" if int(t * 2) % 3 == 1 else "!")
        font = cv2.FONT_HERSHEY_SIMPLEX
        cv2.putText(frame, thought_bubble, (w // 2 + 60, ground_y - int(s * 6)),
                    font, 1.5, palette[2], 3)
    elif action == "running":
        # Motion lines behind runner
        for i in range(5):
            mx = w // 2 - 80 - i * 25 + int(20 * math.sin(t * 3 + i))
            my = ground_y - int(s * 3) + i * 15
            cv2.line(frame, (mx, my), (mx - 30, my),
                     tuple(int(c * 0.3) for c in palette[2]), 2)
    elif action == "jumping":
        # Jump arc indicator
        jump_y = int(30 * abs(math.sin(progress * math.pi * 2 * 2)))
        ground_y = h - 80 - jump_y
    elif action == "presenting":
        # Presentation screen behind character
        screen_x, screen_y = w // 2 - 150, ground_y - int(s * 5)
        cv2.rectangle(frame, (screen_x, screen_y), (screen_x + 300, screen_y + 200),
                      tuple(int(c * 0.3) for c in palette[1]), -1)
        cv2.rectangle(frame, (screen_x, screen_y), (screen_x + 300, screen_y + 200),
                      tuple(int(c * 0.6) for c in palette[2]), 2)
        # Screen content
        for li in range(3):
            bar_y = screen_y + 30 + li * 55
            bar_w = 200 - li * 40
            cv2.rectangle(frame, (screen_x + 50, bar_y), (screen_x + 50 + bar_w, bar_y + 25),
                          tuple(int(c * 0.5) for c in palette[2]), -1)
    elif action == "celebrating":
        # Stars around character
        for i in range(5):
            angle = t * 3 + i * 1.257
            star_x = w // 2 + int(100 * math.cos(angle))
            star_y = ground_y - int(s * 3) + int(50 * math.sin(angle))
            _overlay_emoji(frame, "⭐", star_x, star_y, 30)
    elif action == "pointing":
        # Arrow indicator in pointing direction
        arrow_x = w // 2 + 80
        arrow_y = ground_y - int(s * 3)
        cv2.arrowedLine(frame, (arrow_x, arrow_y), (arrow_x + 80, arrow_y - 40),
                        palette[2], 3)
    elif action == "talking":
        # Speech indicator
        for i in range(3):
            bx = w // 2 + 60 + i * 25
            by = ground_y - int(s * 5) + i * 15
            br = 8 + i * 4
            cv2.circle(frame, (bx, by), br, palette[2], 2)

    pose = _get_pose(action, progress)
    _draw_stick_figure(frame, w // 2, ground_y, s, pose, palette[2], 3)
    _draw_text_overlay(frame, text, w, h)
    return frame

# ── Animation Scene Generators ─────────────────────────────────────────────

def _animate_brain_gears(t, duration, w, h, palette, metaphor, text):
    """🧠 Brain with rotating gears — for thinking/cognition topics."""
    frame = _make_bg(w, h, palette, t, "radial")
    _draw_particles(frame, t, w, h, palette, 15)
    progress = t / max(duration, 0.1)
    # Brain emoji in center
    brain_size = 130 + int(10 * math.sin(progress * math.pi * 2))
    _overlay_emoji(frame, metaphor["primary"], w // 2, h // 2 - 40, brain_size)
    # Rotating gears around brain
    for i in range(3):
        angle = progress * math.pi * 2 + i * 2.094
        radius = 180 + int(20 * math.sin(progress * 0.5 + i))
        gx = w // 2 + int(radius * math.cos(angle))
        gy = h // 2 - 40 + int(radius * math.sin(angle))
        gear_size = 50 + int(15 * math.sin(angle + progress))
        _overlay_emoji(frame, metaphor["secondary"], gx, gy, gear_size)
    # Lightbulb pulsing at top
    lb_size = 70 + int(15 * math.sin(progress * 3))
    lb_alpha = 0.6 + 0.4 * math.sin(progress * 2.5)
    _overlay_emoji(frame, metaphor["tertiary"], w // 2, h // 4 - 20, lb_size)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_plant_growth(t, duration, w, h, palette, metaphor, text):
    """🌱 Plant growing — for growth/habit/development topics."""
    frame = _make_bg(w, h, palette, t, "gradient")
    _draw_particles(frame, t, w, h, palette, 10)
    progress = min(1.0, t / max(duration, 0.1))
    # Sun in corner
    sun_size = 80 + int(10 * math.sin(t))
    _overlay_emoji(frame, "☀️", w - 150, 100, sun_size)
    # Plant grows from bottom
    grow_progress = math.sin(progress * math.pi * 0.5)
    plant_y = h - 100 - int(grow_progress * (h * 0.45))
    plant_size = 60 + int(grow_progress * 80)
    stage = "🌱" if grow_progress < 0.4 else ("🌿" if grow_progress < 0.7 else "🌳")
    _overlay_emoji(frame, stage, w // 2, plant_y, plant_size)
    # Ground line
    ground_y = h - 60
    cv2.line(frame, (w // 2 - 300, ground_y), (w // 2 + 300, ground_y),
             tuple(int(c * 0.5) for c in palette[1]), 3)
    # Roots (lines going down)
    for i in range(3):
        rx = w // 2 - 30 + i * 30
        ry = ground_y
        rl = 20 + int(grow_progress * 40 * (0.5 + 0.5 * math.sin(i * 2.3)))
        cv2.line(frame, (rx, ry), (rx - 10 + i * 10, ry + rl),
                 (120, 160, 100), 2)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_character_action(t, duration, w, h, palette, metaphor, text):
    """🧑 Character action — for human/people topics."""
    frame = _make_bg(w, h, palette, t, "horizontal_bands")
    _draw_particles(frame, t, w, h, palette, 12)
    progress = t / max(duration, 0.1)
    # Multiple characters in a row
    num_chars = 3
    for i in range(num_chars):
        cx = w * (0.2 + 0.6 * i / (num_chars - 1))
        cy = h // 2 + int(20 * math.sin(progress * 2 + i * 1.5))
        char_size = 90 + int(10 * math.sin(progress * 3 + i * 2))
        emoji = metaphor["primary"] if i == 1 else (metaphor["secondary"] if i == 0 else metaphor["tertiary"])
        _overlay_emoji(frame, emoji, int(cx), cy, char_size)
    # Connection lines between characters
    for i in range(num_chars - 1):
        x1 = int(w * (0.2 + 0.6 * i / (num_chars - 1)))
        x2 = int(w * (0.2 + 0.6 * (i + 1) / (num_chars - 1)))
        yy = h // 2 + 60
        alpha = 0.3 + 0.2 * math.sin(progress * 2 + i)
        col = tuple(int(c * alpha) for c in palette[2])
        cv2.line(frame, (x1 + 40, yy), (x2 - 40, yy), col, 2)
        # Pulse dot on line
        dot_progress = (progress + i * 0.33) % 1.0
        dx = int(x1 + (x2 - x1) * dot_progress)
        cv2.circle(frame, (dx, yy), 6, palette[2], -1)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_construction(t, duration, w, h, palette, metaphor, text):
    """🏗️ Building/construction — for build/create topics."""
    frame = _make_bg(w, h, palette, t, "gradient")
    _draw_particles(frame, t, w, h, palette, 8)
    progress = min(1.0, t / max(duration, 0.2))
    # Building rises from bottom
    building_h = int(progress * (h * 0.55))
    building_w = 240
    bx = w // 2 - building_w // 2
    by = h - 80 - building_h
    # Building body
    col_building = tuple(int(c * (0.7 + 0.3 * (1 - progress))) for c in palette[1])
    cv2.rectangle(frame, (bx, by), (bx + building_w, h - 80), col_building, -1)
    cv2.rectangle(frame, (bx, by), (bx + building_w, h - 80), (60, 60, 60), 2)
    # Windows
    win_col = (255, 220, 100) if progress > 0.3 else (100, 100, 120)
    for row in range(int(building_h / 50)):
        for col in range(3):
            wx = bx + 30 + col * 80
            wy = by + 20 + row * 50
            win_alpha = 0.5 + 0.5 * math.sin(t * 2 + row + col)
            wc = tuple(int(c * win_alpha) for c in win_col)
            cv2.rectangle(frame, (wx, wy), (wx + 50, wy + 30), wc, -1)
            cv2.rectangle(frame, (wx, wy), (wx + 50, wy + 30), (40, 40, 40), 1)
    # Crane emoji at top
    crane_y = by - 30
    _overlay_emoji(frame, "🏗️", w // 2, max(30, crane_y), 70)
    # Tools on ground
    for i, tool in enumerate(["🔨", "🔧", "📐"]):
        tx = w // 2 - 150 + i * 150
        ty = h - 40
        _overlay_emoji(frame, tool, tx, ty, 40)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_machinery(t, duration, w, h, palette, metaphor, text):
    """⚙️ Machinery/system — for system/process topics."""
    frame = _make_bg(w, h, palette, t, "radial")
    _draw_particles(frame, t, w, h, palette, 10)
    progress = t / max(duration, 0.1)
    # Large gear in center
    gear_size = 140 + int(20 * math.sin(progress * 4))
    _overlay_emoji(frame, "⚙️", w // 2, h // 2, gear_size)
    # Smaller gears around
    for i in range(4):
        angle = progress * 2 + i * 1.571
        r = 180 + int(15 * math.sin(progress + i))
        gx = w // 2 + int(r * math.cos(angle))
        gy = h // 2 + int(r * math.sin(angle))
        gs = 50 + int(15 * math.sin(angle * 2 + progress))
        _overlay_emoji(frame, "⚙️", gx, gy, gs)
    # Wrenches on sides
    _overlay_emoji(frame, "🔧", w // 4, h // 2, 60)
    _overlay_emoji(frame, "🔧", 3 * w // 4, h // 2, 60)
    # Connection lines (like a diagram)
    for i in range(4):
        angle = i * 1.571
        x1 = w // 2 + int(100 * math.cos(angle))
        y1 = h // 2 + int(100 * math.sin(angle))
        x2 = w // 2 + int(200 * math.cos(angle))
        y2 = h // 2 + int(200 * math.sin(angle))
        alpha = 0.3 + 0.2 * math.sin(progress * 2 + i)
        col = tuple(int(c * alpha) for c in palette[2])
        cv2.line(frame, (x1, y1), (x2, y2), col, 2)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_lightbulb(t, duration, w, h, palette, metaphor, text):
    """💡 Lightbulb — for ideas/innovation topics."""
    frame = _make_bg(w, h, palette, t, "radial")
    progress = t / max(duration, 0.1)
    # Pulsing glow behind bulb
    glow_r = 200 + int(50 * math.sin(progress * 3))
    glow_alpha = 0.1 + 0.15 * math.sin(progress * 2.5)
    glow_col = tuple(int(c * glow_alpha) for c in (255, 220, 100))
    cv2.circle(frame, (w // 2, h // 2 - 30), glow_r, glow_col, -1)
    # Lightbulb
    lb_size = 140 + int(20 * math.sin(progress * 4))
    _overlay_emoji(frame, "💡", w // 2, h // 2 - 40, lb_size)
    # Sparkles around
    for i in range(6):
        angle = progress * 2 + i * 1.047
        r = 160 + int(20 * math.sin(progress * 1.5 + i))
        sx = w // 2 + int(r * math.cos(angle))
        sy = h // 2 - 40 + int(r * math.sin(angle))
        ss = 20 + int(10 * math.sin(progress * 3 + i))
        _overlay_emoji(frame, "✨", sx, sy, ss)
    _draw_particles(frame, t, w, h, palette, 25)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_money_growth(t, duration, w, h, palette, metaphor, text):
    """💰 Money growth — for finance/wealth topics."""
    frame = _make_bg(w, h, palette, t, "radial")
    _draw_particles(frame, t, w, h, palette, 12)
    progress = min(1.0, t / max(duration, 0.2))
    # Chart going up
    chart_x, chart_y = w // 2 - 200, h // 2 + 50
    chart_w, chart_h = 400, 200
    cv2.rectangle(frame, (chart_x, chart_y), (chart_x + chart_w, chart_y + chart_h), (40, 40, 40), 1)
    # Animated line chart
    points = []
    for i in range(10):
        px = chart_x + int(i * chart_w / 9)
        py = chart_y + chart_h - int((0.2 + 0.8 * (i / 9) * progress) * chart_h)
        points.append((px, py))
        cv2.circle(frame, (px, py), 4, palette[2], -1)
    for i in range(len(points) - 1):
        cv2.line(frame, points[i], points[i + 1], palette[2], 3)
    # Money bag on top
    bag_size = 100 + int(15 * math.sin(progress * 3))
    _overlay_emoji(frame, "💰", w // 2, h // 4, bag_size)
    # Coins falling
    for i in range(5):
        coin_x = 100 + i * (w - 200) // 4
        coin_y = int((t * 40 + i * 137) % h)
        coin_size = 25 + int(5 * math.sin(t + i))
        _overlay_emoji(frame, "🪙", coin_x, coin_y, coin_size)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_success_rise(t, duration, w, h, palette, metaphor, text):
    """⭐ Success/achievement — for goal/success topics."""
    frame = _make_bg(w, h, palette, t, "gradient")
    _draw_particles(frame, t, w, h, palette, 18)
    progress = t / max(duration, 0.1)
    # Star pulsing
    star_size = 120 + int(30 * math.sin(progress * 3))
    _overlay_emoji(frame, "⭐", w // 2, h // 3, star_size)
    # Trophy
    trophy_size = 90 + int(15 * math.sin(progress * 2 + 1))
    _overlay_emoji(frame, "🏆", w // 2, 2 * h // 3, trophy_size)
    # Rocket on side
    rocket_x = w // 2 - 200 + int(100 * math.sin(progress * 0.5))
    rocket_y = h // 2 - 100 - int(progress * 100)
    _overlay_emoji(frame, "🚀", rocket_x, rocket_y, 70)
    # Firework particles
    for i in range(8):
        angle = progress * 4 + i * 0.785
        r = 80 + int(60 * math.sin(progress * 5 + i))
        fx = w // 2 + int(r * math.cos(angle))
        fy = h // 3 + int(r * math.sin(angle))
        fs = 10 + int(10 * math.sin(progress * 4 + i * 2))
        _overlay_emoji(frame, "✨", fx, fy, fs)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_learning(t, duration, w, h, palette, metaphor, text):
    """📚 Learning/knowledge — for education/study topics."""
    frame = _make_bg(w, h, palette, t, "horizontal_bands")
    _draw_particles(frame, t, w, h, palette, 10)
    progress = t / max(duration, 0.1)
    # Books
    for i in range(3):
        bx = w // 3 + i * (w // 6)
        by = h // 2 + int(20 * math.sin(progress + i * 2))
        bs = 80 + int(15 * math.sin(progress * 2 + i))
        _overlay_emoji(frame, "📚", bx, by, bs)
    # Graduation cap
    cap_size = 90 + int(10 * math.sin(progress * 2.5))
    _overlay_emoji(frame, "🎓", w // 2, h // 4, cap_size)
    # Lightbulb
    _overlay_emoji(frame, "💡", w // 2 + 180, h // 4, 60)
    # Knowledge particles flowing upward
    for i in range(10):
        kx = int((i * 97.5 + progress * w * 0.3) % w)
        ky = int((h - progress * h * 0.5 * (0.5 + 0.5 * math.sin(i))) % h)
        ks = 8 + int(6 * abs(math.sin(i * 3.1 + progress)))
        ka = 0.3 + 0.3 * abs(math.sin(i * 1.7 + progress))
        col = tuple(int(c * ka) for c in palette[2])
        cv2.circle(frame, (kx, ky), ks, col, -1)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_world_globe(t, duration, w, h, palette, metaphor, text):
    """🌍 World/global — for global topics."""
    frame = _make_bg(w, h, palette, t, "radial")
    _draw_particles(frame, t, w, h, palette, 8)
    progress = t / max(duration, 0.1)
    # Spinning globe (bob up/down)
    globe_size = 140 + int(15 * math.sin(progress * 2))
    gy = h // 2 + int(15 * math.sin(progress * 1.5))
    _overlay_emoji(frame, "🌍", w // 2, gy, globe_size)
    # Connection lines
    for i in range(6):
        angle = i * 1.047 + progress * 0.5
        r = 220
        cx = w // 2 + int(r * math.cos(angle))
        cy = gy + int(r * math.sin(angle))
        alpha = 0.3 + 0.2 * math.sin(progress + i)
        cv2.line(frame, (w // 2, gy), (cx, cy),
                 tuple(int(c * alpha) for c in palette[2]), 2)
        cv2.circle(frame, (cx, cy), 6, palette[2], -1)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_nature_scene(t, duration, w, h, palette, metaphor, text):
    """🌳 Nature scene — for environment/nature topics."""
    frame = _make_bg(w, h, palette, t, "gradient")
    progress = t / max(duration, 0.1)
    # Sky gradient (upper half)
    for y in range(h // 2):
        blend = 0.1 * math.sin(y * 0.005 + t * 0.05)
        frame[y] = np.clip(frame[y].astype(np.float32) * (1 + blend * 0.3), 0, 255).astype(np.uint8)
    # Sun
    sun_size = 90 + int(15 * math.sin(t))
    _overlay_emoji(frame, "☀️", w - 150, 120, sun_size)
    # Clouds
    for i in range(3):
        cloud_x = int((i * 400 + t * 15 + 200) % (w + 400)) - 200
        cloud_y = 60 + i * 50
        _overlay_emoji(frame, "☁️", cloud_x, cloud_y, 50)
    # Mountain
    _overlay_emoji(frame, "⛰️", w // 2, h - 200, 150)
    # Tree on side
    _overlay_emoji(frame, "🌳", w // 4, h - 180, 100)
    # Water
    for y in range(h - 80, h):
        wave = 8 * math.sin(y * 0.05 + t * 2)
        cv2.line(frame, (0, y), (w, y),
                 (40, 80, 140), 1)
    _draw_particles(frame, t, w, h, palette, 12)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_clock_tick(t, duration, w, h, palette, metaphor, text):
    """⏰ Time/clock — for time-related topics."""
    frame = _make_bg(w, h, palette, t, "radial")
    _draw_particles(frame, t, w, h, palette, 10)
    progress = t / max(duration, 0.1)
    # Large clock
    clock_size = 140 + int(10 * math.sin(progress * 2))
    _overlay_emoji(frame, "⏰", w // 2, h // 3, clock_size)
    # Hourglass
    _overlay_emoji(frame, "⌛", w // 2 - 150, h // 2, 80)
    # Calendar
    _overlay_emoji(frame, "📅", w // 2 + 150, h // 2, 80)
    # Time particles flowing
    for i in range(15):
        angle = progress * 2 + i * 0.419
        r = 160 + int(30 * math.sin(progress + i))
        px = w // 2 + int(r * math.cos(angle))
        py = h // 3 + int(r * math.sin(angle))
        col = tuple(int(c * (0.3 + 0.3 * math.sin(progress * 3 + i))) for c in palette[2])
        cv2.circle(frame, (px, py), 3, col, -1)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_strength_power(t, duration, w, h, palette, metaphor, text):
    """💪 Strength/power — for determination topics."""
    frame = _make_bg(w, h, palette, t, "radial")
    _draw_particles(frame, t, w, h, palette, 15, seed=99)
    progress = t / max(duration, 0.1)
    # Flexed arm
    arm_size = 130 + int(20 * math.sin(progress * 3))
    _overlay_emoji(frame, "💪", w // 2 - 80, h // 2, arm_size)
    # Shield
    _overlay_emoji(frame, "🛡️", w // 2 + 80, h // 2, 90)
    # Fire
    fire_size = 80 + int(25 * math.sin(progress * 4))
    _overlay_emoji(frame, "🔥", w // 2, h // 4, fire_size)
    # Energy rings
    for i in range(3):
        r = 120 + i * 60 + int(20 * math.sin(progress * 2 + i))
        alpha = 0.15 + 0.1 * math.sin(progress * 3 + i)
        col = tuple(int(c * alpha) for c in palette[2])
        cv2.circle(frame, (w // 2, h // 2), r, col, 2)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_transformation(t, duration, w, h, palette, metaphor, text):
    """🦋 Transformation/change — for change topics."""
    frame = _make_bg(w, h, palette, t, "gradient")
    _draw_particles(frame, t, w, h, palette, 12)
    progress = t / max(duration, 0.1)
    # Butterfly (symbol of transformation)
    b_size = 110 + int(20 * math.sin(progress * 3))
    by = h // 3 + int(20 * math.sin(progress * 2))
    _overlay_emoji(frame, "🦋", w // 2 - 100, by, b_size)
    # Spiral
    _overlay_emoji(frame, "🔄", w // 2 + 100, h // 3, 80)
    # Caterpillar (before)
    _overlay_emoji(frame, "🐛", w // 4, 2 * h // 3, 60)
    # Transition arrow
    arrow_len = int(150 * min(1.0, progress * 2))
    if arrow_len > 10:
        col = tuple(int(c * 0.7) for c in palette[2])
        cv2.arrowedLine(frame, (w // 2 - arrow_len, 2 * h // 3),
                        (w // 2 + arrow_len, 2 * h // 3), col, 3)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_health_fitness(t, duration, w, h, palette, metaphor, text):
    """❤️ Health/fitness — for health topics."""
    frame = _make_bg(w, h, palette, t, "radial")
    _draw_particles(frame, t, w, h, palette, 12)
    progress = t / max(duration, 0.1)
    # Heart pulsing
    heart_size = 130 + int(25 * math.sin(progress * 4))
    _overlay_emoji(frame, "❤️", w // 2, h // 3, heart_size)
    # Running person
    _overlay_emoji(frame, "🏃", w // 2 - 120, h // 2 + 50, 80)
    # Strong arm
    _overlay_emoji(frame, "💪", w // 2 + 120, h // 2 + 50, 80)
    # ECG line
    ecg_y = h - 120
    ecg_points = []
    for i in range(50):
        ex = int(200 + (w - 400) * i / 49)
        ey = ecg_y + int(20 * (
            math.sin(i * 0.5 + progress * 3) * 0.5 +
            (1 if abs(i - 25) < 3 else 0) * 3 +
            math.sin(i * 0.2) * 0.3
        ))
        ecg_points.append((ex, ey))
    for i in range(len(ecg_points) - 1):
        cv2.line(frame, ecg_points[i], ecg_points[i + 1], (100, 255, 100), 3)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_animal_action(t, duration, w, h, palette, metaphor, text):
    """🦁 Animals — for animal/nature topics."""
    frame = _make_bg(w, h, palette, t, "gradient")
    _draw_particles(frame, t, w, h, palette, 8)
    progress = t / max(duration, 0.1)
    # Main animal in center
    animal_size = 130 + int(20 * math.sin(progress * 2))
    ay = h // 2 + int(20 * math.sin(progress * 2.5))
    _overlay_emoji(frame, metaphor["primary"], w // 2, ay, animal_size)
    # Secondary animals
    _overlay_emoji(frame, metaphor["secondary"], w // 4, h // 2 + 30, 70)
    _overlay_emoji(frame, metaphor["tertiary"], 3 * w // 4, h // 2 + 30, 70)
    # Grass at bottom
    for i in range(20):
        gx = i * (w // 20)
        gh = 20 + int(15 * math.sin(i * 1.3 + progress))
        cv2.line(frame, (gx, h - 20), (gx, h - 20 - gh),
                 (60, 140, 60), 2)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_fire_spark(t, duration, w, h, palette, metaphor, text):
    """🔥 Fire/passion — for passion/spirit topics."""
    frame = _make_bg(w, h, palette, t, "radial")
    progress = t / max(duration, 0.1)
    # Central fire
    fire_size = 150 + int(30 * math.sin(progress * 4))
    _overlay_emoji(frame, "🔥", w // 2, h // 2, fire_size)
    # Sparkles around
    for i in range(10):
        angle = progress * 3 + i * 0.628
        r = 120 + int(60 * math.sin(progress * 2 + i * 1.7))
        sx = w // 2 + int(r * math.cos(angle))
        sy = h // 2 + int(r * math.sin(angle))
        ss = 15 + int(15 * abs(math.sin(progress * 5 + i * 2.3)))
        _overlay_emoji(frame, "✨", sx, sy, ss)
    # Glow
    for r in range(5):
        radius = 200 + r * 30 + int(20 * math.sin(progress * 3 + r))
        alpha = 0.04 - r * 0.006
        if alpha > 0:
            col = tuple(int(c * alpha) for c in (255, 200, 50))
            cv2.circle(frame, (w // 2, h // 2), radius, col, -1)
    _draw_text_overlay(frame, text, w, h)
    return frame

def _animate_tools_method(t, duration, w, h, palette, metaphor, text):
    """🔧 Tools/methods — for practical approach topics."""
    frame = _make_bg(w, h, palette, t, "horizontal_bands")
    _draw_particles(frame, t, w, h, palette, 8)
    progress = t / max(duration, 0.1)
    # Tools arranged in a row
    tools = ["🔧", "🛠️", "📐", "⚙️", "🔨"]
    for i, tool in enumerate(tools):
        tx = w * (0.1 + 0.8 * i / (len(tools) - 1))
        ty = h // 2 + int(25 * math.sin(progress * 2 + i * 1.3))
        ts = 60 + int(15 * math.sin(progress * 3 + i * 2.1))
        _overlay_emoji(frame, tool, int(tx), ty, ts)
    # Method steps (numbered circles)
    for i in range(4):
        sx = w // 5 + i * (w // 6)
        sy = h // 4
        r = 35
        alpha = 0.5 + 0.5 * (progress > (i * 0.25))
        col = tuple(int(c * alpha) for c in palette[2])
        cv2.circle(frame, (sx, sy), r, col, -1)
        cv2.circle(frame, (sx, sy), r, (60, 60, 60), 2)
        cv2.putText(frame, str(i + 1), (sx - 10, sy + 10),
                    cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)
        if i < 3:
            cv2.line(frame, (sx + r + 5, sy), (sx + w // 6 - r - 5, sy),
                     tuple(int(c * 0.5) for c in palette[2]), 2)
    _draw_text_overlay(frame, text, w, h)
    return frame

# ── Animation Dispatcher ───────────────────────────────────────────────────

_ANIMATION_REGISTRY = {
    "brain_gears": _animate_brain_gears,
    "plant_growth": _animate_plant_growth,
    "character_action": _animate_character_action,
    "construction": _animate_construction,
    "machinery": _animate_machinery,
    "lightbulb": _animate_lightbulb,
    "money_growth": _animate_money_growth,
    "success_rise": _animate_success_rise,
    "learning": _animate_learning,
    "world_globe": _animate_world_globe,
    "nature_scene": _animate_nature_scene,
    "clock_tick": _animate_clock_tick,
    "strength_power": _animate_strength_power,
    "transformation": _animate_transformation,
    "health_fitness": _animate_health_fitness,
    "animal_action": _animate_animal_action,
    "fire_spark": _animate_fire_spark,
    "tools_method": _animate_tools_method,
}

def generate_animated_scene_clip(shot, size=(WIDTH, HEIGHT)):
    """Generate topic-relevant animated scene with characters/objects using emoji metaphors."""
    duration = shot.get("duration", 5.0)
    w, h = size
    palette = _palette(shot)
    metaphor = _detect_metaphor(shot)
    # Get display text from subtitles
    subtitles = shot.get("subtitles", [])
    display_text = ""
    if subtitles:
        display_text = subtitles[0].get("text", "")
    if not display_text:
        display_text = shot.get("description", "")
    # Stick figure actions for character-driven metaphors
    stick_actions = {
        "character_action": "thinking",
        "health_fitness": "running",
        "success_rise": "celebrating",
        "learning": "writing",
        "lightbulb": "presenting",
        "strength_power": "talking",
        "construction": "presenting",
        "tools_method": "pointing",
    }
    stick_action = stick_actions.get(metaphor["animation"])
    if stick_action:
        def make_frame(t):
            return _animate_stick_scene(t, duration, w, h, palette, metaphor, display_text, stick_action)
        return VideoClip(make_frame, duration=duration)
    anim_func = _ANIMATION_REGISTRY.get(metaphor["animation"], _animate_brain_gears)
    def make_frame(t):
        return anim_func(t, duration, w, h, palette, metaphor, display_text)
    return VideoClip(make_frame, duration=duration)

def generate_fallback_clip(shot, size=(WIDTH, HEIGHT), seed_override=0):
    """Generate a concept visualization: 60% stock photos → 40% AI scene → procedural → text.
    v3.0: Stock photos (Pexels/Pixabay) are primary for speed; AI scene is secondary.

    If shot["visualStyle"] == "Manga" we route to the manga render pipeline instead.
    """
    # ── MANGA STYLE ROUTE ──────────────────────────────────────────────────
    if _HAS_MANGA and str(shot.get("visualStyle", "")).lower() in ("manga", "comic", "manga panel"):
        try:
            return _generate_manga_clip(shot, size)
        except Exception as e:
            print(f"[Render] manga clip failed, fallback to text: {e}")

    shot_id = shot.get("id", "")
    variety = hash(shot_id + "variety") % 10
    use_stock_first = (hash(shot_id + "stock_first") & 0x7FFFFFFF) % 10 < 6  # 60%

    def _build_ai_prompt():
        prompt_parts = []
        desc = shot.get("description", "")
        if desc:
            prompt_parts.append(desc[:100])
        scene_name = shot.get("sceneName", shot.get("scene_name", ""))
        if scene_name and scene_name not in ("Unknown", "Scene"):
            prompt_parts.append(scene_name)
        emotion = shot.get("emotion", "neutral")
        if emotion in ("curiosity", "wonder", "awe"):
            prompt_parts.append("beautiful majestic scene")
        elif emotion in ("inspiration", "aspiration", "hope"):
            prompt_parts.append("uplifting inspiring scene")
        elif emotion in ("tension", "urgency", "mystery"):
            prompt_parts.append("atmospheric moody scene")
        elif emotion in ("calm", "reverence", "satisfaction"):
            prompt_parts.append("peaceful serene scene")
        return ", ".join(p for p in prompt_parts if p) or "beautiful cinematic scene"

    def _try_ai_scene():
        try:
            from ai_image_generator import AIImageGenerator
            ai_gen = AIImageGenerator()
            prompt = _build_ai_prompt()
            cache_key = f"ai_scene_{shot_id}_{seed_override}"
            style = shot.get("visualStyle", shot.get("style", ""))
            emotion = shot.get("emotion", "neutral")
            ai_img = ai_gen.generate(prompt, cache_key=cache_key, emotion=emotion, style=style, use_llm=True)
            if ai_img is not None:
                w, h = size
                duration = shot.get("duration", 5.0)
                if ai_img.shape[:2] != (h, w):
                    ai_img = cv2.resize(ai_img, (w, h), interpolation=cv2.INTER_LANCZOS4)
                _ai_cache_image = ai_img.copy()
                def ai_scene_frame(t):
                    nonlocal _ai_cache_image
                    progress = t / max(duration, 0.1)
                    scale = 1.0 + 0.03 * progress
                    new_w, new_h = int(w * scale), int(h * scale)
                    zoomed = cv2.resize(_ai_cache_image, (new_w, new_h), interpolation=cv2.INTER_LANCZOS4)
                    cx, cy = (new_w - w) // 2, (new_h - h) // 2
                    frame = zoomed[cy:cy+h, cx:cx+w]
                    return frame
                print(f"[Render] AI scene for {shot_id}")
                return VideoClip(ai_scene_frame, duration=duration)
        except Exception as e:
            print(f"[Render] AI scene gen failed: {e}")
        return None

    def _try_stock_photo():
        clip = generate_ai_concept_clip(shot, size)
        if clip is not None:
            print(f"[Render] Stock photo for {shot_id}")
            return clip
        return None

    # 60% stock first, 40% AI first
    if use_stock_first:
        result = _try_stock_photo()
        if result is not None:
            return result
        result = _try_ai_scene()
        if result is not None:
            return result
    else:
        result = _try_ai_scene()
        if result is not None:
            return result
        result = _try_stock_photo()
        if result is not None:
            return result

    # 3. Animated metaphor scene (was primary, now fallback)
    if variety < 5:
        return generate_animated_scene_clip(shot, size)

    # 4. Richer procedural from asset_generator.py (footage / motion graphic)
    w, h = size
    duration = shot.get("duration", 5.0)
    shot_type = shot.get("shotType", "Wide Shot (WS)")
    movement = shot.get("movement", "static")
    scene_name = shot.get("sceneName", shot.get("scene_name", ""))
    seed = hash(f"{shot_id}_fallback") & 0x7FFFFFFF
    try:
        pal = _asset_gen_palette(scene_name)
        is_motion = variety >= 7
        if is_motion:
            def _mg_frame(t):
                return generate_motion_graphic_frame(t, duration, shot_type, movement, pal, seed)
            return VideoClip(_mg_frame, duration=duration)
        else:
            def _fg_frame(t):
                return generate_footage_frame(t, duration, shot_type, movement, pal, seed)
            return VideoClip(_fg_frame, duration=duration)
    except Exception as e:
        print(f"[Render] asset_generator procedural failed: {e}")

    # 5. Text overlay (final guaranteed fallback)
    desc = shot.get("description", "")
    emotion = shot.get("emotion", "neutral")
    palette = _palette(shot)
    bg_color, mid_color, accent = palette
    lines = _text_lines(desc, 35)
    font = cv2.FONT_HERSHEY_SIMPLEX
    font_big = cv2.FONT_HERSHEY_DUPLEX
    rng = __import__("random").Random(hash(shot.get("id", "")))

    def make_frame(t):
        frame = np.ones((h, w, 3), dtype=np.uint8) * np.array(bg_color, dtype=np.uint8)
        for y in range(h):
            blend = 0.03 * math.sin(y * 0.003 + t * 0.2)
            frame[y] = np.clip(frame[y].astype(np.float32) * (1 + blend), 0, 255).astype(np.uint8)
        lx = w // 2 - 200
        ly = h // 2 - 80 + int(15 * math.sin(t * 0.8))
        cv2.line(frame, (lx, ly), (lx + 400, ly), accent, 2)
        if lines:
            title = lines[0]
            ts = cv2.getTextSize(title, font_big, 1.2, 2)[0]
            tx = (w - ts[0]) // 2
            ty = h // 2 - 20
            cv2.putText(frame, title, (tx, ty), font_big, 1.2, (60, 60, 80), 2)
            for li, line in enumerate(lines[1:4]):
                ls = cv2.getTextSize(line, font, 0.8, 1)[0]
                cv2.putText(frame, line, ((w - ls[0]) // 2, ty + 50 + li * 35), font, 0.8, (100, 100, 120), 1)
        for _ in range(8):
            px = int((rng.random() * w + t * 30 * rng.random()) % w)
            py = int((rng.random() * h + t * 15 * (rng.random() - 0.5)) % h)
            ps = rng.randint(2, 5)
            cv2.circle(frame, (px, py), ps, (200, 200, 210), -1)
        return frame

    return VideoClip(make_frame, duration=duration)


# ── Manga Style Pipeline ──────────────────────────────────────────────────────

def _generate_manga_clip(shot, size=(WIDTH, HEIGHT)):
    """Render a manga-styled shot.

    Delegates to manga_render.make_manga_clip, which mirrors the real
    youtube-book-ai AdvancedIllustrationRenderer pipeline:
      - SDXL manga background (if available) -> motion_engine.build_advanced_clip
        (parallax + camera rig + atmosphere + animated prop), then inkified.
      - else procedural scene_illustrator composer (60+ rich scenes), inkified,
        with camera rig. Both get a manga panel border + screen-tone.
    """
    if not _HAS_MANGA:
        return None
    return make_manga_clip(shot, size)


# ── Virtual Camera System ───────────────────────────────────────────────────

def apply_camera_motion(clip, shot, size=(WIDTH, HEIGHT)):
    """Apply virtual camera movement to a clip."""
    movement = shot.get("movement", shot.get("motion", "static")).lower()
    duration = shot.get("duration", 5.0)
    if movement in ("static", "", "none"):
        return clip

    def make_frame(t):
        frame = clip.get_frame(t)
        h, w = frame.shape[:2]
        progress = t / max(duration, 0.1)
        scale, dx, dy = 1.0, 0, 0

        if "push" in movement or "dolly in" in movement:
            scale = 1.0 + 0.06 * progress
        elif "pull" in movement or "dolly out" in movement or "pull back" in movement:
            scale = 1.0 - 0.04 * progress
        elif "pan" in movement:
            dx = int(80 * (progress - 0.5))
        elif "tilt" in movement:
            dy = int(60 * (progress - 0.5))
        elif "orbit" in movement:
            dx = int(40 * math.sin(progress * 2 * math.pi))
            dy = int(20 * math.cos(progress * 2 * math.pi))
        elif "track" in movement:
            dx = int(100 * progress)

        if scale != 1.0:
            new_w, new_h = int(w * scale), int(h * scale)
            frame = cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_LANCZOS4)
            cx, cy = (new_w - w) // 2, (new_h - h) // 2
            frame = frame[cy:cy+h, cx:cx+w]

        if dx != 0 or dy != 0:
            M = np.float32([[1, 0, dx], [0, 1, dy]])
            frame = cv2.warpAffine(frame, M, (w, h), borderMode=cv2.BORDER_REPLICATE)

        return frame

    return VideoClip(make_frame, duration=duration)

# ── Typography System ──────────────────────────────────────────────────────

def apply_animated_typography(clip, shot, scene_name="", size=(WIDTH, HEIGHT)):
    """Overlay animated typography — now with PIL-based rendering for sharper text.
    Falls back to PIL with Arial font, then to OpenCV if PIL fails.
    """
    subtitles = shot.get("subtitles", [])
    if not subtitles:
        return clip
    h, w = size[1], size[0]
    style = shot.get("subtitleStyle", {})
    highlights = {h["word"].lower(): h for h in style.get("highlightWords", [])}
    anim_type = style.get("animation", {}).get("entry", "fade_in")

    # Try to load a modern font via PIL
    pil_font_large = None
    pil_font_small = None
    use_pil = False
    font_paths = [
        "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/ARIAL.TTF",
        "/System/Library/Fonts/Helvetica.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for fp in font_paths:
        if os.path.exists(fp):
            try:
                pil_font_large = ImageFont.truetype(fp, 38)
                pil_font_small = ImageFont.truetype(fp, 32)
                use_pil = True
                break
            except:
                continue

    def composite_frame(t):
        frame = clip.get_frame(t)
        if frame.shape[:2] != (h, w):
            frame = cv2.resize(frame, (w, h))
        if frame.dtype != np.uint8:
            frame = np.clip(frame, 0, 255).astype(np.uint8)

        for sub in subtitles:
            txt = sub.get("text", "")
            st = sub.get("startTime", 0)
            et = sub.get("endTime", shot.get("duration", 5.0))
            dur = et - st
            if dur <= 0 or not txt.strip():
                continue
            if t < st or t >= et:
                continue

            local_t = t - st
            progress = local_t / max(dur, 0.1)
            alpha = 1.0
            offset_x = 0
            display_text = txt
            if anim_type == "fade_in":
                alpha = min(1.0, progress * 3)
                if alpha < 0.01:
                    continue
            elif anim_type == "slide":
                offset_x = int(100 * (1 - progress))
            elif anim_type == "typewriter":
                visible_chars = int(len(txt) * min(1.0, progress * 2))
                display_text = txt[:visible_chars]
            elif anim_type == "word_scale":
                pass  # handled per-word below
            elif anim_type == "word_sequence":
                pass  # handled per-word below

            margin = 60
            line_height = 46 if use_pil else 42
            y_base = h - 80
            x_pos = margin + offset_x
            current_line = 0
            words = display_text.split()

            for wi, word in enumerate(words):
                word_clean = word.lower().strip(",.!?!")
                is_highlight = word_clean in highlights
                fsize = 1.0
                word_color = (255, 255, 255)
                if is_highlight:
                    fsize = highlights[word_clean].get("scale", 1.3)
                    word_color = (50, 200, 255)

                # Per-word animation
                word_alpha = alpha
                word_offset = 0
                if anim_type == "word_sequence":
                    word_progress = max(0, min(1, (progress * len(words) - wi) / 2))
                    word_alpha = min(1.0, word_progress * 3)
                    word_offset = int(30 * (1 - word_alpha))
                elif anim_type == "word_scale":
                    word_progress = max(0, min(1, (progress * len(words) - wi) / 2))
                    word_alpha = min(1.0, word_progress * 3)
                    fsize = fsize * (0.5 + 0.5 * word_alpha)

                if word_alpha < 0.05:
                    x_pos += 20
                    continue

                if use_pil:
                    font = pil_font_large if fsize >= 1.0 else pil_font_small
                    # Calculate text size using PIL
                    pil_img = Image.new('RGBA', (1, 1), (0, 0, 0, 0))
                    pil_draw = ImageDraw.Draw(pil_img)
                    bbox = pil_draw.textbbox((0, 0), word, font=font)
                    tw = bbox[2] - bbox[0]
                    th = bbox[3] - bbox[1]
                    
                    if x_pos + tw > w - margin:
                        current_line += 1
                        x_pos = margin + offset_x + word_offset
                    
                    if y_base - current_line * line_height < 20:
                        break
                    
                    line_y = y_base - current_line * line_height
                    pill_pad = 8
                    
                    # Draw background pill
                    overlay = Image.new('RGBA', (w, h), (0, 0, 0, 0))
                    draw = ImageDraw.Draw(overlay)
                    pill_rect = [
                        x_pos - pill_pad, line_y - th - pill_pad + 8,
                        x_pos + tw + pill_pad, line_y + pill_pad + 8
                    ]
                    draw.rounded_rectangle(pill_rect, radius=6, fill=(0, 0, 0, int(153 * word_alpha)))
                    draw.rounded_rectangle(pill_rect, radius=6, outline=(60, 60, 60, int(255 * word_alpha)), width=1)
                    
                    # Draw text
                    text_color = (*word_color, int(255 * word_alpha))
                    draw.text((x_pos, line_y - th + 8), word, font=font, fill=text_color)
                    
                    # Composite overlay onto frame
                    overlay_np = np.array(overlay)
                    alpha_overlay = overlay_np[:, :, 3].astype(np.float32) / 255.0
                    for c in range(3):
                        frame[:, :, c] = (frame[:, :, c].astype(np.float32) * (1 - alpha_overlay) +
                                         overlay_np[:, :, c].astype(np.float32) * alpha_overlay).astype(np.uint8)
                    
                    x_pos += tw + 20
                else:
                    ts = cv2.getTextSize(word, cv2.FONT_HERSHEY_SIMPLEX, fsize * 0.9, 2)[0]
                    if x_pos + ts[0] > w - margin:
                        current_line += 1
                        x_pos = margin + offset_x + word_offset
                    
                    line_y = y_base - current_line * line_height
                    if line_y < 20:
                        break
                    
                    pill_pad = 8
                    cv2.rectangle(frame,
                        (x_pos - pill_pad, line_y - ts[1] - pill_pad),
                        (x_pos + ts[0] + pill_pad, line_y + pill_pad),
                        (0, 0, 0), -1)
                    cv2.rectangle(frame,
                        (x_pos - pill_pad, line_y - ts[1] - pill_pad),
                        (x_pos + ts[0] + pill_pad, line_y + pill_pad),
                        (60, 60, 60), 1)
                    cv2.putText(frame, word, (x_pos, line_y), cv2.FONT_HERSHEY_SIMPLEX, fsize * 0.9, word_color, 2)
                    x_pos += ts[0] + 20

        return frame

    return VideoClip(composite_frame, duration=clip.duration)

# ── Color Normalization Pipeline ───────────────────────────────────────────

_color_ref = {"mean": None, "std": None}

def reset_color_reference():
    _color_ref["mean"] = None
    _color_ref["std"] = None

def normalize_colors(frame):
    """Auto brightness, contrast, exposure, white balance, saturation — bright documentary look.
    v2.0: More aggressive exposure fix for underexposed content (QC reported 76.3% underexposed).
    """
    if frame is None or frame.size == 0:
        return np.zeros((HEIGHT, WIDTH, 3), dtype=np.uint8)
    if frame.shape[:2] != (HEIGHT, WIDTH):
        frame = cv2.resize(frame, (WIDTH, HEIGHT), interpolation=cv2.INTER_LANCZOS4)
    if frame.ndim == 2:
        frame = cv2.cvtColor(frame, cv2.COLOR_GRAY2RGB)
    elif frame.shape[2] == 4:
        frame = frame[:, :, :3]
    elif frame.shape[2] != 3:
        frame = frame[:, :, :3]
    if frame.dtype != np.uint8:
        frame = np.clip(frame, 0, 255).astype(np.uint8)
    h, w = frame.shape[:2]
    if h % 2 != 0 or w % 2 != 0:
        frame = cv2.resize(frame, (w - w % 2, h - h % 2))
    frame = np.ascontiguousarray(frame)

    # Step 1: Gamma correction for dark areas (more aggressive)
    gray = cv2.cvtColor(frame, cv2.COLOR_RGB2GRAY).astype(np.float32)
    mean_brightness = np.mean(gray)
    if mean_brightness < 140:
        gamma = math.log(0.5) / math.log(max(mean_brightness / 255.0, 0.01))
        gamma = max(1.0, min(gamma, 2.5))
        lookup = np.array([((i / 255.0) ** (1.0 / gamma)) * 255 for i in range(256)], dtype=np.uint8)
        frame = cv2.LUT(frame, lookup)

    # Step 2: LAB-based brightness + contrast boost (more aggressive)
    lab = cv2.cvtColor(frame, cv2.COLOR_RGB2LAB).astype(np.float32)
    l, a, b = cv2.split(lab.copy())
    l_mean = np.mean(l)

    target_l = 185 if l_mean < 170 else 210
    if l_mean < target_l:
        boost = (target_l - l_mean) * 1.5
        l = np.clip(l + boost, 0, 255)

    # Contrast: auto-stretch with percentile clipping
    l_min, l_max = np.percentile(l, [1, 99])
    if l_max > l_min:
        l = np.clip((l - l_min) * (255.0 / (l_max - l_min)), 0, 255)

    # Shadow lifting: brighten bottom 15% more
    shadow_mask = l < 60
    l[shadow_mask] = np.clip(l[shadow_mask] * 1.3, 0, 255)

    # White balance: neutralize a/b
    a_mean, b_mean = np.mean(a), np.mean(b)
    a = np.clip(a - (a_mean - 128) * 0.4, 0, 255)
    b = np.clip(b - (b_mean - 128) * 0.4, 0, 255)

    try:
        lab = cv2.merge([l, a, b])
        rgb = cv2.cvtColor(lab.astype(np.uint8), cv2.COLOR_LAB2RGB)
    except cv2.error:
        return frame

    # Saturation boost (more aggressive)
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    hsv[:,:,1] = np.clip(hsv[:,:,1] * 1.2, 0, 255)
    rgb = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB)

    return rgb

def color_consistency_frame(frame):
    """Match frame color stats to scene reference."""
    if _color_ref["mean"] is None:
        _color_ref["mean"] = np.mean(frame, axis=(0,1))
        _color_ref["std"] = np.std(frame, axis=(0,1))
        return frame
    f_mean = np.mean(frame, axis=(0,1))
    f_std = np.std(frame, axis=(0,1))
    result = frame.astype(np.float32)
    for c in range(3):
        if f_std[c] > 1:
            result[:,:,c] = ((result[:,:,c] - f_mean[c]) * (_color_ref["std"][c] / f_std[c]) + _color_ref["mean"][c])
    return np.clip(result, 0, 255).astype(np.uint8)

# ── Transition Library ────────────────────────────────────────────────────

def _make_whip_pan(clip_a_end, clip_b_start, trans_dur, direction='right'):
    """Whip pan: fast directional blur transition."""
    w, h = WIDTH, HEIGHT
    a_mf = clip_a_end.make_frame
    b_mf = clip_b_start.make_frame
    def whip_frame(t):
        progress = t / max(trans_dur, 0.01)
        if progress < 0.5:
            frame = a_mf(t)
            blur_amount = int(progress * 2 * 40)
            if blur_amount > 0:
                if direction == 'right':
                    kernel = np.zeros((blur_amount, blur_amount))
                    kernel[:, blur_amount // 2] = 1.0 / blur_amount
                elif direction == 'left':
                    kernel = np.zeros((blur_amount, blur_amount))
                    kernel[:, blur_amount // 2] = 1.0 / blur_amount
                else:
                    kernel = np.ones((blur_amount, 1)) / blur_amount
                frame = cv2.filter2D(frame, -1, kernel)
            return frame
        else:
            frame = b_mf(t)
            blur_amount = int((1 - progress) * 2 * 40)
            if blur_amount > 0:
                if direction == 'right':
                    kernel = np.zeros((blur_amount, blur_amount))
                    kernel[:, blur_amount // 2] = 1.0 / blur_amount
                elif direction == 'left':
                    kernel = np.zeros((blur_amount, blur_amount))
                    kernel[:, blur_amount // 2] = 1.0 / blur_amount
                else:
                    kernel = np.ones((blur_amount, 1)) / blur_amount
                frame = cv2.filter2D(frame, -1, kernel)
            return frame
    return VideoClip(whip_frame, duration=trans_dur)

def _make_slide(clip_a_end, clip_b_start, trans_dur, direction='right'):
    """Slide transition: one clip pushes the other off-screen."""
    w, h = WIDTH, HEIGHT
    a_mf = clip_a_end.make_frame
    b_mf = clip_b_start.make_frame
    def slide_frame(t):
        progress = t / max(trans_dur, 0.01)
        frame_a = a_mf(t)
        frame_b = b_mf(t)
        if direction == 'right':
            offset = int(w * progress)
            result = frame_a.copy()
            result[:, :w-offset] = frame_a[:, offset:]
            result[:, w-offset:] = frame_b[:, :offset]
        elif direction == 'left':
            offset = int(w * progress)
            result = frame_a.copy()
            result[:, offset:] = frame_a[:, :w-offset]
            result[:, :offset] = frame_b[:, w-offset:]
        elif direction == 'up':
            offset = int(h * progress)
            result = frame_a.copy()
            result[offset:] = frame_a[:h-offset]
            result[:offset] = frame_b[h-offset:]
        else:
            offset = int(h * progress)
            result = frame_a.copy()
            result[:h-offset] = frame_a[offset:]
            result[h-offset:] = frame_b[:offset]
        return result
    return VideoClip(slide_frame, duration=trans_dur)

def _make_zoom_transition(clip_a_end, clip_b_start, trans_dur, zoom_in=True):
    """Zoom transition: zoom into clip A, then zoom out from clip B."""
    w, h = WIDTH, HEIGHT
    a_mf = clip_a_end.make_frame
    b_mf = clip_b_start.make_frame
    def zoom_frame(t):
        progress = t / max(trans_dur, 0.01)
        if zoom_in:
            frame = a_mf(t)
            scale = 1.0 + 0.3 * progress
            new_w, new_h = int(w * scale), int(h * scale)
            zoomed = cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_LANCZOS4)
            cx, cy = (new_w - w) // 2, (new_h - h) // 2
            return zoomed[cy:cy+h, cx:cx+w]
        else:
            frame = b_mf(t)
            scale = 1.0 - 0.3 * (1 - progress)
            new_w, new_h = int(w * scale), int(h * scale)
            zoomed = cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_LANCZOS4)
            result = np.ones((h, w, 3), dtype=np.uint8) * 255
            x_off = (w - new_w) // 2
            y_off = (h - new_h) // 2
            result[y_off:y_off+new_h, x_off:x_off+new_w] = zoomed
            return result
    return VideoClip(zoom_frame, duration=trans_dur)

TRANSITION_FUNCTIONS = {
    "whip_pan_right": lambda a, b, d: _make_whip_pan(a, b, d, 'right'),
    "whip_pan_left": lambda a, b, d: _make_whip_pan(a, b, d, 'left'),
    "slide_right": lambda a, b, d: _make_slide(a, b, d, 'right'),
    "slide_left": lambda a, b, d: _make_slide(a, b, d, 'left'),
    "slide_up": lambda a, b, d: _make_slide(a, b, d, 'up'),
    "slide_down": lambda a, b, d: _make_slide(a, b, d, 'down'),
    "zoom_in": lambda a, b, d: _make_zoom_transition(a, b, d, True),
    "zoom_out": lambda a, b, d: _make_zoom_transition(a, b, d, False),
}

def apply_transition(clip_a, clip_b, trans_type="Cross Dissolve", trans_dur=0.3):
    if trans_dur <= 0:
        return concatenate_videoclips([clip_a, clip_b])
    dur_a = clip_a.duration
    dur_b = clip_b.duration
    # Clamp transition duration to avoid errors with short clips
    max_trans = min(dur_a, dur_b) * 0.49
    trans_dur = min(trans_dur, max_trans)
    if trans_dur <= 0:
        return concatenate_videoclips([clip_a, clip_b])

    a_end = clip_a.subclipped(dur_a - trans_dur, dur_a)
    b_start = clip_b.subclipped(0, trans_dur)

    # Check custom transitions first
    trans_key = trans_type.lower().replace(" ", "_")
    if trans_key in TRANSITION_FUNCTIONS:
        custom_trans = TRANSITION_FUNCTIONS[trans_key](a_end, b_start, trans_dur)
        result = concatenate_videoclips([
            clip_a.subclipped(0, dur_a - trans_dur),
            custom_trans,
            clip_b.subclipped(trans_dur, dur_b)
        ])
        return result

    if trans_type in ("Fade", "Cross Dissolve", "Fade to Black"):
        a_end = a_end.with_effects([vfx.FadeOut(trans_dur)])
        b_start = b_start.with_effects([vfx.FadeIn(trans_dur)])
    elif trans_type == "Light Flash":
        flash = ImageClip(np.ones((HEIGHT, WIDTH, 3), dtype=np.uint8) * 255, duration=trans_dur * 0.3)
        a_end = CompositeVideoClip([a_end.with_effects([vfx.FadeOut(trans_dur)]), flash.with_position("center")])
        b_start = b_start.with_effects([vfx.FadeIn(trans_dur)])
    elif trans_type == "Fade Through White":
        white = ImageClip(np.ones((HEIGHT, WIDTH, 3), dtype=np.uint8) * 255, duration=trans_dur * 0.5)
        a_fade = a_end.with_effects([vfx.FadeOut(trans_dur * 0.5)])
        b_start = b_start.with_effects([vfx.FadeIn(trans_dur * 0.5)])
        a_end = CompositeVideoClip([a_fade, white.with_start(a_fade.duration - 0.05)])
    else:
        a_end = a_end.with_effects([vfx.FadeOut(trans_dur)])
        b_start = b_start.with_effects([vfx.FadeIn(trans_dur)])

    middle = concatenate_videoclips([a_end, b_start])
    result = concatenate_videoclips([
        clip_a.subclipped(0, dur_a - trans_dur),
        middle,
        clip_b.subclipped(trans_dur, dur_b)
    ])
    return result

# ── Shot Assembly Pipeline ─────────────────────────────────────────────────

# ── Avatar helpers (Phase 2.2) ─────────────────────────────────────────────

_avatar_clip_cache: dict[str, object] = {}

def _is_avatar_shot(shot):
    """Check if shot has explicit avatar flag set by VideoComposer."""
    return bool(shot.get("useAvatar", False))

def _build_avatar_overlay(shot, size=(WIDTH, HEIGHT)):
    """Generate and composite avatar overlay clip."""
    avatar = _get_ai_avatar()
    if not avatar:
        return None
    duration = shot.get("duration", 5.0)
    text = shot.get("description", "")
    if not text:
        subtitles = shot.get("subtitles", [])
        if subtitles:
            text = subtitles[0].get("text", "")
    if not text or len(text) < 5:
        text = " "
    emotion = shot.get("emotion", "friendly")
    try:
        video_path = avatar.generate_clip(text, duration=duration, emotion=emotion)
        if video_path and os.path.exists(video_path):
            from moviepy import VideoFileClip
            clip = VideoFileClip(video_path)
            # Scale avatar to bottom-right corner
            av_w, av_h = 480, 640
            if clip.w > av_w:
                clip = clip.resized(width=av_w)
            # Position: bottom-right with margin
            margin = 40
            pos_x = size[0] - av_w - margin
            pos_y = size[1] - av_h - margin
            clip = clip.with_position((pos_x, pos_y))
            return clip
    except Exception as e:
        print(f"[Avatar] Overlay failed: {e}")
    return None

# ── Shot Assembly ──────────────────────────────────────────────────────────

def build_shot(shot, assets_dir, size=(WIDTH, HEIGHT)):
    """Full pipeline: generate clip → process → overlay assets last.
    v3.0: Auto-retry on frozen frames — sample 3 frames, re-generate if static.
    """
    def _is_frozen(clip):
        """Check if clip produces identical frames across time (frozen)."""
        try:
            dur = clip.duration
            f1 = clip.get_frame(0.0)
            f2 = clip.get_frame(dur * 0.4)
            f3 = clip.get_frame(dur * 0.8)
            diff1 = np.mean(np.abs(f1.astype(np.float32) - f2.astype(np.float32)))
            diff2 = np.mean(np.abs(f2.astype(np.float32) - f3.astype(np.float32)))
            return diff1 < 3.0 and diff2 < 3.0
        except:
            return False

    for attempt in range(3):
        try:
            composed = generate_fallback_clip(shot, size, seed_override=attempt)
        except Exception as e:
            print(f"[Render] Shot gen attempt {attempt} failed: {e}")
            composed = None

        if composed is None:
            duration = shot.get("duration", 5.0)
            palette = _palette(shot)
            def emergency_frame(t):
                frame = _make_bg(WIDTH, HEIGHT, palette, t, "gradient")
                _draw_text_overlay(frame, shot.get("description", "Loading..."), WIDTH, HEIGHT)
                return frame
            composed = VideoClip(emergency_frame, duration=duration)

        if not _is_frozen(composed):
            break
        print(f"[Render] Frozen frame detected (attempt {attempt}), re-generating...")
    else:
        print(f"[Render] WARN: Shot {shot.get('id','?')} frozen after 3 attempts")
        duration = shot.get("duration", 5.0)
        palette = _palette(shot)
        def emergency_frame(t):
            frame = _make_bg(WIDTH, HEIGHT, palette, t, "gradient")
            _draw_text_overlay(frame, shot.get("description", "Loading..."), WIDTH, HEIGHT)
            return frame
        composed = VideoClip(emergency_frame, duration=duration)

    # 2. Virtual camera  (SKIP for Manga: manga clips already carry their own
    #    camera rig + panel border; extra crop/zoom would break the koma frame)
    _is_manga = _HAS_MANGA and str(shot.get("visualStyle", "")).lower() in ("manga", "comic", "manga panel")
    if not _is_manga:
        try:
            composed = apply_camera_motion(composed, shot, size)
        except Exception as e:
            print(f"[Render] Camera motion failed: {e}")

    # 3. Color normalization (bright/cinematic look) — FIX: catch errors per-frame
    #    SKIP for Manga to preserve the black & white ink aesthetic.
    if not _is_manga:
        orig_mf = composed.make_frame
        def color_frame(t):
            try:
                return normalize_colors(orig_mf(t))
            except Exception:
                return orig_mf(t)
        composed = composed.with_effects([lambda: None]).with_make_frame(color_frame)

        # 4. Cinematic post-processing (vignette + grain + enhanced effects)
        orig_mf2 = composed.make_frame
        def cinematic_frame(t):
            try:
                frame = orig_mf2(t)
                emotion = shot.get("emotion", "neutral")
                # Intensity based on emotion
                v_strength = 0.35 if emotion in ("tension", "mystery", "fear") else 0.20
                g_intensity = 0.020 if emotion in ("nostalgic", "dream") else 0.012
                frame = apply_vignette(frame, v_strength)
                frame = apply_grain(frame, g_intensity)
                return frame
            except Exception:
                return orig_mf2(t)
        composed = composed.with_effects([lambda: None]).with_make_frame(cinematic_frame)

    # 5. AI Avatar overlay (Phase 2.2)
    if shot.get("useAvatar", False):
        try:
            avatar_clip = _build_avatar_overlay(shot, size)
            if avatar_clip:
                composed = CompositeVideoClip([composed, avatar_clip.with_position("center")], size=size)
        except Exception as e:
            print(f"[Render] Avatar overlay failed: {e}")

    # 6. Typography
    try:
        composed = apply_animated_typography(composed, shot, "", size)
    except Exception as e:
        print(f"[Render] Typography failed: {e}")

    # 7. Layer asset overlays
    try:
        overlay_result = compose_shot_layers(shot, assets_dir, size)
        if overlay_result is not None:
            composed = CompositeVideoClip([composed, overlay_result], size=size)
    except Exception as e:
        print(f"[Render] Layer overlay failed: {e}")

    composed = composed.with_fps(FPS)
    return composed

# ── Audio ──────────────────────────────────────────────────────────────────

def build_audio(audio_track, voice_path, output_dir, total_duration=None):
    """Build composite audio from voiceover + music + SFX.
    v2.0: Proper music ducking during voiceover, volume normalization.
    """
    clips = []
    # Voiceover
    voiceover_duration = 0
    if voice_path and os.path.exists(voice_path):
        vc = AudioFileClip(voice_path)
        voiceover_duration = vc.duration
        # Normalize voiceover to -3dB
        vc = vc.with_effects([MultiplyVolume(1.0)])
        clips.append(vc)
    
    # Background music
    music_path = os.path.join(output_dir, "background_music.wav")
    if os.path.exists(music_path):
        try:
            mc = AudioFileClip(music_path)
            # Duck music during voiceover: quiet when speaking, normal otherwise
            if voice_path and os.path.exists(voice_path) and voiceover_duration > 1:
                # Music plays at 25% volume during voiceover
                music_quiet = mc.subclipped(0, min(voiceover_duration, mc.duration))
                music_quiet = music_quiet.with_effects([afx.MultiplyVolume(0.25)])
                # Music plays at 60% volume in silence
                if mc.duration > voiceover_duration:
                    music_loud = mc.subclipped(voiceover_duration, mc.duration)
                    music_loud = music_loud.with_effects([afx.MultiplyVolume(0.60)])
                    music_combined = CompositeAudioClip([music_quiet, music_loud.with_start(voiceover_duration)])
                else:
                    music_combined = music_quiet
                clips.append(music_combined)
            else:
                mc = mc.with_effects([afx.MultiplyVolume(0.40)])
                clips.append(mc)
        except Exception as e:
            print(f"[Audio] Music load failed: {e}")
    
    # Sound effects
    for sfx in audio_track.get("soundEffects", []):
        sfx_type = sfx.get("type", "")
        sfx_time = sfx.get("time", 0)
        sfx_dur = sfx.get("duration", 0.5)
        vol = sfx.get("volume", -15)
        if sfx_type == "whoosh":
            sr = 44100
            t_arr = np.linspace(0, sfx_dur, int(sfx_dur * sr))
            wave = np.sin(2 * np.pi * 200 * t_arr * (1 + 3 * t_arr / sfx_dur)) * np.exp(-3 * t_arr / sfx_dur)
            wave = wave * 10 ** (vol / 20)
            sfx_clip = AudioArrayClip(wave[:, None], fps=sr).with_start(sfx_time)
            clips.append(sfx_clip)
    
    if not clips:
        return None
    if len(clips) == 1:
        return clips[0]
    composite = CompositeAudioClip(clips)
    # Trim to total duration if specified
    if total_duration and composite.duration > total_duration:
        composite = composite.subclipped(0, total_duration)
    return composite

# ── Kinetic Typography ─────────────────────────────────────────────────────

def make_kinetic_typography_clip(text, duration, size=(WIDTH, HEIGHT), font_scale=1.0, color=(255, 255, 255),
                                  bg_color=(0, 0, 0, 0), entry_effect="typewriter", fps=FPS):
    """Generate a kinetic typography clip with animated text entry.

    Effects: typewriter, fade_in, slide_up, scale_in, bounce_in
    """
    w, h = size
    font = cv2.FONT_HERSHEY_SIMPLEX
    base_scale = 1.2 * font_scale
    thickness = 2

    # Word wrap
    words = text.split()
    lines = []
    current_line = ""
    for word in words:
        test_line = current_line + " " + word if current_line else word
        ts = cv2.getTextSize(test_line, font, base_scale, thickness)[0]
        if ts[0] > w - 80 and current_line:
            lines.append(current_line)
            current_line = word
        else:
            current_line = test_line
    if current_line:
        lines.append(current_line)

    line_height = int(50 * font_scale)
    total_text_height = len(lines) * line_height
    start_y = (h - total_text_height) // 2

    def make_frame(t):
        frame = np.zeros((h, w, 4), dtype=np.uint8)
        progress = t / max(duration, 0.1)
        progress = min(progress, 1.0)

        for li, line in enumerate(lines):
            ty = start_y + li * line_height
            # Entry effect per character group
            chars_visible = int(len(line) * progress)
            if entry_effect == "typewriter":
                display_text = line[:chars_visible]
            elif entry_effect == "fade_in":
                display_text = line
                alpha = progress
            elif entry_effect == "slide_up":
                display_text = line
                ty += int(60 * (1 - progress))
            elif entry_effect == "scale_in":
                display_text = line
                scale = 0.5 + 0.5 * progress
            else:
                display_text = line

            if not display_text:
                continue

            ts = cv2.getTextSize(display_text, font, base_scale, thickness)[0]
            tx = (w - ts[0]) // 2

            if entry_effect == "fade_in":
                overlay = frame.copy()
                cv2.putText(overlay, display_text, (tx, ty), font, base_scale, color + (255,), thickness)
                cv2.addWeighted(overlay, alpha, frame, 1 - alpha, 0, frame)
            elif entry_effect == "scale_in":
                scale = max(0.01, 0.5 + 0.5 * progress)
                scaled_font = base_scale * scale
                if scaled_font > 0.1:
                    ts2 = cv2.getTextSize(display_text, font, scaled_font, thickness)[0]
                    tx2 = (w - ts2[0]) // 2
                    ty2 = ty + int((ts[1] - ts2[1]) * 0.5)
                    cv2.putText(frame, display_text, (tx2, ty2), font, scaled_font, color + (255,), thickness)
            else:
                cv2.putText(frame, display_text, (tx, ty), font, base_scale, color + (255,), thickness)

        return frame

    return VideoClip(make_frame, duration=duration)

# ── Animated Diagram Generator ─────────────────────────────────────────────

def make_diagram_clip(diagram_type, nodes, duration, size=(WIDTH, HEIGHT), palette=None, fps=FPS):
    """Generate an animated diagram clip.

    diagram_type: 'flowchart', 'tree', 'cycle', 'pyramid'
    nodes: list of dicts with {label, x_ratio, y_ratio, color?}
    Connections are drawn automatically based on diagram_type.
    """
    w, h = size
    if palette is None:
        palette = DEFAULT_PALETTE
    bg, primary, accent = palette

    def make_frame(t):
        frame = np.ones((h, w, 3), dtype=np.uint8) * np.array(bg, dtype=np.uint8)
        progress = t / max(duration, 0.1)
        progress = min(progress, 1.0)

        # Draw connections first
        for i, node in enumerate(nodes):
            nx = int(node.get("x_ratio", 0.5) * w)
            ny = int(node.get("y_ratio", 0.5) * h)

            if diagram_type == "flowchart" and i < len(nodes) - 1:
                nnx = int(nodes[i + 1].get("x_ratio", 0.5) * w)
                nny = int(nodes[i + 1].get("y_ratio", 0.5) * h)
                # Animated line drawing
                line_end = int(progress * ((nnx - nx) ** 2 + (nny - ny) ** 2) ** 0.5)
                if line_end > 10:
                    ratio = min(1.0, line_end / max(((nnx - nx) ** 2 + (nny - ny) ** 2) ** 0.5, 1))
                    cx = int(nx + (nnx - nx) * ratio)
                    cy = int(ny + (nny - ny) * ratio)
                    cv2.arrowedLine(frame, (nx, ny), (cx, cy), primary, 2, tipLength=0.08)

            elif diagram_type == "cycle" and i < len(nodes):
                # Draw connections between adjacent nodes in a circle
                next_i = (i + 1) % len(nodes)
                nnx = int(nodes[next_i].get("x_ratio", 0.5) * w)
                nny = int(nodes[next_i].get("y_ratio", 0.5) * h)
                line_end = int(progress * ((nnx - nx) ** 2 + (nny - ny) ** 2) ** 0.5)
                if line_end > 10:
                    ratio = min(1.0, line_end / max(((nnx - nx) ** 2 + (nny - ny) ** 2) ** 0.5, 1))
                    cx = int(nx + (nnx - nx) * ratio)
                    cy = int(ny + (nny - ny) * ratio)
                    cv2.line(frame, (nx, ny), (cx, cy), accent, 2)

            elif diagram_type == "tree":
                if i > 0:
                    parent_idx = (i - 1) // 2
                    px = int(nodes[parent_idx].get("x_ratio", 0.5) * w)
                    py = int(nodes[parent_idx].get("y_ratio", 0.5) * h)
                    line_end = int(progress * ((px - nx) ** 2 + (py - ny) ** 2) ** 0.5)
                    if line_end > 10:
                        ratio = min(1.0, line_end / max(((px - nx) ** 2 + (py - ny) ** 2) ** 0.5, 1))
                        cx = int(nx + (px - nx) * (1 - ratio))
                        cy = int(ny + (py - ny) * (1 - ratio))
                        cv2.line(frame, (nx, ny), (cx, cy), accent, 2)

        # Draw nodes
        visible_count = max(1, int(len(nodes) * progress))
        for i in range(visible_count):
            node = nodes[i]
            nx = int(node.get("x_ratio", 0.5) * w)
            ny = int(node.get("y_ratio", 0.5) * h)
            label = node.get("label", "")
            node_color = node.get("color", accent)

            # Draw node circle/rect with pulsing
            pulse = 1.0 + 0.05 * math.sin(t * 3 + i * 1.5)
            radius = int(30 * pulse)
            cv2.circle(frame, (nx, ny), radius, node_color, -1)
            cv2.circle(frame, (nx, ny), radius, tuple(int(c * 0.6) for c in node_color), 2)

            # Draw label
            font = cv2.FONT_HERSHEY_SIMPLEX
            ts = cv2.getTextSize(label, font, 0.5, 1)[0]
            lx = nx - ts[0] // 2
            ly = ny + ts[1] // 2
            cv2.putText(frame, label, (lx, ly), font, 0.5, (255, 255, 255), 1)

        return frame

    return VideoClip(make_frame, duration=duration)

# ── Morphing Shapes ────────────────────────────────────────────────────────

def make_morph_shape_clip(shapes, duration, size=(WIDTH, HEIGHT), palette=None, fps=FPS):
    """Generate a morphing shape animation between given shape definitions.

    shapes: list of dicts with {type: 'circle'|'square'|'triangle'|'star', cx, cy, radius, color?}
    The clip morphs between consecutive shapes.
    """
    w, h = size
    if palette is None:
        palette = DEFAULT_PALETTE
    bg, _, accent = palette

    def draw_shape(frame, cx, cy, radius, shape_type, color, progress):
        if shape_type == "circle":
            cv2.circle(frame, (cx, cy), max(1, int(radius * progress)), color, -1)
        elif shape_type == "square":
            side = int(radius * 1.4 * progress)
            x1, y1 = max(0, cx - side // 2), max(0, cy - side // 2)
            x2, y2 = min(w, cx + side // 2), min(h, cy + side // 2)
            cv2.rectangle(frame, (x1, y1), (x2, y2), color, -1)
        elif shape_type == "triangle":
            pts = np.array([
                [cx, cy - int(radius * progress)],
                [cx - int(radius * 0.866 * progress), cy + int(radius * 0.5 * progress)],
                [cx + int(radius * 0.866 * progress), cy + int(radius * 0.5 * progress)],
            ], np.int32)
            cv2.fillPoly(frame, [pts], color)
        elif shape_type == "star":
            points = []
            for j in range(5):
                angle = j * 2 * math.pi / 5 - math.pi / 2
                outer_r = radius * progress
                points.append((int(cx + outer_r * math.cos(angle)), int(cy + outer_r * math.sin(angle))))
                angle2 = angle + math.pi / 5
                inner_r = radius * 0.4 * progress
                points.append((int(cx + inner_r * math.cos(angle2)), int(cy + inner_r * math.sin(angle2))))
            pts = np.array(points, np.int32)
            cv2.fillPoly(frame, [pts], color)
        return frame

    def make_frame(t):
        progress = t / max(duration, 0.1)
        progress = min(progress, 1.0)
        frame = np.ones((h, w, 3), dtype=np.uint8) * np.array(bg, dtype=np.uint8)

        num_shapes = len(shapes)
        if num_shapes == 0:
            return frame

        # Calculate which two shapes to morph between
        segment_duration = 1.0 / max(num_shapes - 1, 1)
        current_segment = min(int(progress / segment_duration), num_shapes - 2)
        segment_progress = (progress - current_segment * segment_duration) / segment_duration

        s1 = shapes[current_segment]
        s2 = shapes[min(current_segment + 1, num_shapes - 1)]

        # Interpolate position
        cx = int(s1.get("cx", w // 2) * (1 - segment_progress) + s2.get("cx", w // 2) * segment_progress)
        cy = int(s1.get("cy", h // 2) * (1 - segment_progress) + s2.get("cy", h // 2) * segment_progress)
        r1 = s1.get("radius", 50)
        r2 = s2.get("radius", 50)
        radius = r1 * (1 - segment_progress) + r2 * segment_progress
        c1 = s1.get("color", accent)
        c2 = s2.get("color", accent)
        color = tuple(int(c1[i] * (1 - segment_progress) + c2[i] * segment_progress) for i in range(3))

        # Morph between shape types
        morph_progress = segment_progress
        # Draw intermediate morph: blend of both shapes
        draw_shape(frame, cx, cy, radius, s1["type"], color, 1.0 - morph_progress * 0.5)
        draw_shape(frame, cx, cy, radius, s2["type"], color, morph_progress * 0.5 + 0.1)

        return frame

    return VideoClip(make_frame, duration=duration)

# ── Enhanced Transitions ───────────────────────────────────────────────────

def transition_fade_through_color(clip1, clip2, duration=0.5, color=(0, 0, 0)):
    """Fade clip1 to solid color then fade to clip2."""
    w, h = clip1.size if hasattr(clip1, 'size') else (WIDTH, HEIGHT)
    mid_frame = np.ones((h, w, 3), dtype=np.uint8) * np.array(color, dtype=np.uint8)

    # Fade out to color
    def fade_out(t):
        frame = clip1.get_frame(min(t, clip1.duration - 0.001))
        alpha = t / max(duration * 0.5, 0.01)
        alpha = min(alpha, 1.0)
        blended = frame.astype(np.float32) * (1 - alpha) + mid_frame.astype(np.float32) * alpha
        return blended.astype(np.uint8)

    # Fade in from color
    def fade_in(t):
        alpha = t / max(duration * 0.5, 0.01)
        alpha = min(alpha, 1.0)
        frame = clip2.get_frame(min(t, clip2.duration - 0.001))
        blended = mid_frame.astype(np.float32) * (1 - alpha) + frame.astype(np.float32) * alpha
        return blended.astype(np.uint8)

    fade_out_clip = VideoClip(fade_out, duration=duration)
    fade_in_clip = VideoClip(fade_in, duration=duration)
    return concatenate_videoclips([fade_out_clip, fade_in_clip], method="compose")

def transition_scale_zoom(clip1, clip2, duration=0.4):
    """Zoom into center of clip1, cross-fade to clip2 zoomed out."""
    w, h = clip1.size if hasattr(clip1, 'size') else (WIDTH, HEIGHT)

    def make_zoom_out(t, src_clip):
        progress = t / max(duration, 0.01)
        progress = min(progress, 1.0)
        scale = 1.0 + 0.2 * progress
        frame = src_clip.get_frame(min(t, src_clip.duration - 0.001))
        new_w, new_h = int(w * scale), int(h * scale)
        resized = cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_LANCZOS4)
        cx = (new_w - w) // 2
        cy = (new_h - h) // 2
        return resized[cy:cy+h, cx:cx+w]

    def make_zoom_in(t, src_clip):
        progress = t / max(duration, 0.01)
        progress = min(progress, 1.0)
        scale = 1.2 - 0.2 * progress
        frame = src_clip.get_frame(min(t, src_clip.duration - 0.001))
        new_w, new_h = int(w * scale), int(h * scale)
        resized = cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_LANCZOS4)
        cx = (new_w - w) // 2
        cy = (new_h - h) // 2
        return resized[cy:cy+h, cx:cx+w]

    zoom_out = VideoClip(lambda t: make_zoom_out(t, clip1), duration=duration)
    zoom_in = VideoClip(lambda t: make_zoom_in(t, clip2), duration=duration)

    # Cross-fade between the two
    def cross_fade(t):
        a = zoom_out.get_frame(min(t, zoom_out.duration - 0.001))
        b = zoom_in.get_frame(min(t, zoom_in.duration - 0.001))
        alpha = t / max(duration, 0.01)
        alpha = min(alpha, 1.0)
        return (a.astype(np.float32) * (1 - alpha) + b.astype(np.float32) * alpha).astype(np.uint8)

    return VideoClip(cross_fade, duration=duration)

def transition_wipe(clip1, clip2, duration=0.5, direction='left'):
    """Wipe transition: clip1 slides out, clip2 slides in."""
    w, h = clip1.size if hasattr(clip1, 'size') else (WIDTH, HEIGHT)

    def make_frame(t):
        progress = t / max(duration, 0.01)
        progress = min(progress, 1.0)
        frame1 = clip1.get_frame(min(t, clip1.duration - 0.001))
        frame2 = clip2.get_frame(min(t, clip2.duration - 0.001))

        result = np.zeros_like(frame1)
        offset = int(w * progress)

        if direction == 'left':
            # Clip1 slides left, clip2 comes from right
            result[:, max(0, w-offset):w] = frame2[:, 0:min(offset, w)]
            result[:, 0:w-offset] = frame1[:, offset:w]
        elif direction == 'right':
            result[:, 0:offset] = frame2[:, w-offset:w]
            result[:, offset:w] = frame1[:, 0:w-offset]
        elif direction == 'up':
            result[max(0, h-offset):h, :] = frame2[0:min(offset, h), :]
            result[0:h-offset, :] = frame1[offset:h, :]
        elif direction == 'down':
            result[0:offset, :] = frame2[h-offset:h, :]
            result[offset:h, :] = frame1[0:h-offset, :]

        return result

    return VideoClip(make_frame, duration=duration)

# ── Main Render ────────────────────────────────────────────────────────────

def render(timeline_path, output_path, logo_path=None, script_path=None, voice_path=None, assets_dir=None, music_path=None):
    global _AI_USED_URLS
    _AI_USED_URLS.clear()
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    print(f"[Render] Loading timeline: {timeline_path}")
    timeline = load_json(timeline_path)
    scenes = timeline["scenes"]
    resolution = timeline.get("resolution", {"width": WIDTH, "height": HEIGHT})
    rt_width, rt_height = resolution["width"], resolution["height"]
    fps = timeline.get("frameRate", FPS)
    total_dur = sum(s.get("duration", 0) for s in scenes)
    print(f"[Render] Resolution: {rt_width}x{rt_height}, FPS: {fps}, Total: {total_dur:.2f}s")

    # Resolve asset directory
    pipeline_dir = os.path.dirname(os.path.dirname(timeline_path)) if "publish" not in timeline_path else os.path.dirname(os.path.dirname(os.path.dirname(timeline_path)))
    if assets_dir is None:
        assets_dir = os.path.join(pipeline_dir, "assets")
    print(f"[Render] Asset directory: {assets_dir}")
    os.makedirs(assets_dir, exist_ok=True)

    # Count available real assets
    total_shots = sum(len(s["shots"]) for s in scenes)
    real_assets = sum(1 for s in scenes for sh in s["shots"] if find_asset(sh.get("id", sh.get("shotId","")), assets_dir))
    print(f"[Render] Assets found: {real_assets}/{total_shots} shots have media files")

    # Load script text for voiceover fallback
    script_text = ""
    if script_path and os.path.exists(script_path):
        sd = load_json(script_path)
        if isinstance(sd, dict):
            sections = sd.get("sections", [])
            if sections and isinstance(sections[0], dict):
                script_text = " ".join(s.get("text", s.get("content", "")) for s in sections)
            else:
                script_text = sd.get("body", sd.get("content", ""))

    # Generate background music if not provided
    output_dir = os.path.dirname(output_path)
    music_cache_dir = os.path.dirname(pipeline_dir) if "publish" in output_dir else output_dir
    music_output_path = music_path or os.path.join(music_cache_dir, "background_music.wav")
    if not music_path or not os.path.exists(music_path):
        try:
            from music_engine import generate_background_music
            # Detect dominant emotion from timeline for music style
            emotions = [s.get("emotion", "neutral") for s in scenes for _ in s.get("shots", [])]
            dominant_emotion = max(set(emotions), key=emotions.count) if emotions else "neutral"
            emotion_to_music_style = {
                "curiosity": "cinematic_ambient", "wonder": "cinematic_ambient",
                "awe": "cinematic_ambient", "anticipation": "tension",
                "urgency": "tension", "inspiration": "uplifting",
                "aspiration": "uplifting", "hope": "uplifting",
                "calm": "calm", "reverence": "calm", "satisfaction": "calm",
                "focus": "calm", "mystery": "tension", "fear": "tension",
                "joy": "uplifting", "excitement": "energetic",
                "anger": "energetic", "sadness": "calm",
            }
            style = emotion_to_music_style.get(dominant_emotion, "cinematic_ambient")
            print(f"[Render] Generating {style} background music ({total_dur:.1f}s)...")
            generate_background_music(total_dur + 2.0, style, music_output_path)
            print(f"[Render] Background music: {music_output_path}")
        except Exception as e:
            print(f"[Render] Music generation failed (non-fatal): {e}")
    else:
        print(f"[Render] Using provided music: {music_path}")

    all_scene_clips = []
    for si, scene in enumerate(scenes):
        snum = scene.get("sceneNumber", si + 1)
        sname = scene.get("name", f"Scene {snum}")
        dur = scene.get("duration", 0)
        print(f"[Render] Scene {snum}: {sname} ({len(scene['shots'])} shots, {dur:.1f}s)")

        shot_clips = []
        for shi, shot in enumerate(scene["shots"]):
            sid = shot.get("id", shot.get("shotId", f"s{si+1}_sh{shi+1}"))
            print(f"[Render]   Shot {sid}: {shot.get('assetType','?')} ({shot['duration']:.2f}s)")
            clip = build_shot(shot, assets_dir, (rt_width, rt_height))
            shot_clips.append(clip)

        if not shot_clips:
            continue

        scene_video = concatenate_videoclips(shot_clips, method="compose")
        scene_temp = os.path.join(os.path.dirname(output_path) or ".", f"_scene_{snum}.mp4")
        scene_video.write_videofile(scene_temp, fps=fps, codec="libx264",
            preset="fast", audio_codec=None,
            ffmpeg_params=["-crf", "23", "-pix_fmt", "yuv420p"], logger=None)
        all_scene_clips.append(scene_temp)
        del scene_video
        gc.collect()

    if not all_scene_clips:
        print("[Render] No clips!")
        return

    # Concatenate scene temp files with ffmpeg
    print("[Render] Concatenating scenes...")
    concat_file = os.path.join(os.path.dirname(output_path) or ".", "_concat_list.txt")
    with open(concat_file, "w") as f:
        for sc in all_scene_clips:
            f.write(f"file '{os.path.basename(sc)}'\n")
    temp_concat = os.path.join(os.path.dirname(output_path) or ".", "_temp_concat.mp4")
    subprocess.run([
        "ffmpeg", "-y", "-f", "concat", "-safe", "0",
        "-i", concat_file,
        "-c", "copy",
        temp_concat
    ], capture_output=True)
    os.remove(concat_file)

    # Clean up scene temp files
    for sc in all_scene_clips:
        try: os.remove(sc)
        except: pass

    final_video = VideoFileClip(temp_concat)
    gc.collect()
    print(f"[Render] Final duration: {final_video.duration:.2f}s")

    # Audio with background music
    print("[Render] Building audio...")
    audio_track = timeline.get("audioTrack", {})
    output_dir = os.path.dirname(output_path)
    # Use generated background music
    composite_audio = build_audio(audio_track, voice_path, output_dir, total_duration=final_video.duration)
    if composite_audio:
        final_video = final_video.with_audio(composite_audio)
    else:
        print("[Render] No audio available")

    # Write temp video
    temp_video = os.path.join(os.path.dirname(output_path) or ".", "_temp_video.mp4")
    print("[Render] Writing temp video...")
    try:
        final_video.write_videofile(temp_video, fps=fps, codec="libx264",
            preset="fast", audio_codec=None,
            ffmpeg_params=["-crf", "23", "-pix_fmt", "yuv420p"], logger=None)
        gc.collect()
    except Exception as e:
        print(f"[Render] Temp video failed: {e}")
        return

    # Audio extraction for final encode
    wav_path = os.path.join(os.path.dirname(output_path) or ".", "_temp_audio.wav")
    if voice_path and os.path.exists(voice_path):
        shutil.copy2(voice_path, wav_path)
    elif script_text.strip():
        tts_ok = generate_voiceover(script_text, wav_path)
        if not tts_ok:
            generate_test_audio(final_video.duration, wav_path)
    else:
        generate_test_audio(final_video.duration, wav_path)

    # Final encode with upscale
    print(f"[Render] Final encode: {output_path}")

    scale_filter = f"scale={rt_width}:{rt_height}:flags=lanczos,format=yuv420p"
    vcodec = "libx264"
    enc_params = ["-preset", "fast", "-crf", "20", "-b:v", "8M", "-maxrate", "10M", "-bufsize", "16M", "-profile:v", "main", "-level:v", "4.0"]
    ffmpeg_cmd = ["ffmpeg", "-y", "-i", temp_video, "-i", wav_path, "-vf", scale_filter, "-c:v", vcodec] + enc_params + ["-c:a", "aac", "-ar", "44100", "-ac", "1", "-b:a", "192k", "-map", "0:v:0", "-map", "1:a:0", "-shortest", output_path]
    ffmpeg_log = os.path.join(os.path.dirname(output_path) or ".", "_ffmpeg_debug.log")
    with open(ffmpeg_log, "w") as f:
        f.write("CMD: " + " ".join(ffmpeg_cmd) + "\n")
    try:
        result = subprocess.run(ffmpeg_cmd, capture_output=True, text=True, timeout=1200)
        with open(ffmpeg_log, "a") as f:
            f.write(f"EXIT: {result.returncode}\nSTDERR:\n{result.stderr}\n")
        if result.returncode != 0:
            print(f"[Render] FFmpeg failed (exit {result.returncode}), trying medium preset...")
            ffmpeg_cmd[ffmpeg_cmd.index("-preset") + 1] = "medium"
            subprocess.run(ffmpeg_cmd, capture_output=True, text=True, timeout=600)
        print(f"[Render] Complete: {output_path}")
        probe = subprocess.run(['ffprobe','-v','quiet','-print_format','json','-show_streams',output_path], capture_output=True, text=True)
        pd = json.loads(probe.stdout)
        for ps in pd.get('streams', []):
            ct = ps.get('codec_type','?')
            if ct == 'video':
                print(f"[Render] Video: {ps['codec_name']} {ps.get('width')}x{ps.get('height')} {ps.get('r_frame_rate','?')}fps")
            elif ct == 'audio':
                print(f"[Render] Audio: {ps['codec_name']} {ps.get('sample_rate')}Hz {ps.get('channels')}ch")
    except subprocess.TimeoutExpired:
        print("[Render] Encoding timed out")
    except Exception as e:
        print(f"[Render] Encoding error: {e}")
    finally:
        for tmp in [temp_video, wav_path]:
            try:
                if os.path.exists(tmp):
                    os.remove(tmp)
            except: pass

# ── Utilities (kept from v2) ───────────────────────────────────────────────

def load_json(path):
    print(f"[DEBUG] load_json called with: {repr(path)}")
    with open(path, encoding='utf-8') as f:
        return json.load(f)

def generate_voiceover(text, out_path, voice="id-ID-ArdiNeural"):
    try:
        import asyncio, edge_tts
        mp3 = out_path.replace('.wav', '.mp3')
        asyncio.run(edge_tts.Communicate(text, voice).save(mp3))
        subprocess.run(['ffmpeg','-y','-i',mp3,'-acodec','pcm_s16le','-ar','44100','-ac','1',out_path], capture_output=True)
        if os.path.exists(mp3):
            os.remove(mp3)
        return True
    except:
        return False

def generate_test_audio(duration, out_path, freq=440):
    sr = 44100
    t = np.linspace(0, duration, int(sr * duration))
    wave = 0.1 * np.sin(2 * np.pi * freq * t)
    import struct, wave as wav_mod
    with wav_mod.open(out_path, 'w') as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(sr)
        for s in wave:
            f.writeframes(struct.pack('<h', int(s * 32767)))

# ── Typography Overlay ─────────────────────────────────────────────────────

def apply_typography(clip, text_lines, duration, size=(WIDTH, HEIGHT), fps=FPS):
    """Overlay animated typography on an existing clip.

    text_lines: list of dicts with {text, position, entry_effect, color?, scale?, highlight?}
      position: 'top', 'center', 'bottom', 'bottom_left', 'bottom_right', 'top_left', 'top_right'
      entry_effect: 'typewriter', 'fade_in', 'slide_up', 'scale_in', 'bounce_in'
      highlight: optional list of words to emphasize with different color/size
    """
    w, h = size
    font = cv2.FONT_HERSHEY_SIMPLEX
    position_map = {
        'top': ((w // 2, int(h * 0.15)), 'center'),
        'center': ((w // 2, h // 2), 'center'),
        'bottom': ((w // 2, int(h * 0.88)), 'center'),
        'bottom_left': ((int(w * 0.15), int(h * 0.88)), 'left'),
        'bottom_right': ((int(w * 0.85), int(h * 0.88)), 'right'),
        'top_left': ((int(w * 0.15), int(h * 0.15)), 'left'),
        'top_right': ((int(w * 0.85), int(h * 0.15)), 'right'),
    }

    orig_make_frame = clip.make_frame

    def enhanced_make_frame(t):
        frame = orig_make_frame(t).copy()
        progress = t / max(duration, 0.1)
        progress = min(progress, 1.0)

        for tl in text_lines:
            text = tl.get("text", "")
            if not text:
                continue
            pos_key = tl.get("position", "center")
            entry = tl.get("entry_effect", "fade_in")
            color = tl.get("color", (255, 255, 255))
            scale = tl.get("scale", 1.0)
            highlight_words = tl.get("highlight", [])
            base_scale = 0.8 * scale
            thickness = 2

            (origin, anchor) = position_map.get(pos_key, ((w // 2, h // 2), 'center'))

            if entry == "typewriter":
                chars_visible = int(len(text) * progress)
                display_text = text[:chars_visible]
            elif entry in ("fade_in", "bounce_in"):
                alpha = progress
                display_text = text
            elif entry == "slide_up":
                offset_y = int(60 * (1 - progress))
                display_text = text
            elif entry == "scale_in":
                cur_scale = base_scale * (0.3 + 0.7 * progress)
                display_text = text
            else:
                display_text = text

            if not display_text:
                continue

            if entry == "scale_in":
                ts = cv2.getTextSize(display_text, font, cur_scale, thickness)[0]
            else:
                ts = cv2.getTextSize(display_text, font, base_scale, thickness)[0]

            if anchor == 'center':
                tx = origin[0] - ts[0] // 2
            elif anchor == 'left':
                tx = origin[0]
            else:
                tx = origin[0] - ts[0]

            ty = origin[1]

            if entry in ("fade_in", "bounce_in"):
                overlay = frame.copy()
                cv2.putText(overlay, display_text, (tx, ty), font, base_scale, color + (255,), thickness)
                cv2.addWeighted(overlay, alpha, frame, 1 - alpha, 0, frame)
            elif entry == "slide_up":
                cv2.putText(frame, display_text, (tx, ty + offset_y), font, base_scale, color + (255,), thickness)
            elif entry == "scale_in":
                if cur_scale > 0.1:
                    cv2.putText(frame, display_text, (tx, ty), font, cur_scale, color + (255,), thickness)
            else:
                cv2.putText(frame, display_text, (tx, ty), font, base_scale, color + (255,), thickness)

            # Highlight specific words with emphasis
            if highlight_words and entry != "typewriter":
                for hw in highlight_words:
                    hw_text = hw.get("word", "")
                    hw_color = hw.get("color", (255, 215, 0))
                    hw_scale = hw.get("scale", 1.3)
                    if hw_text and hw_text in display_text:
                        idx = display_text.find(hw_text)
                        if idx >= 0:
                            before = display_text[:idx]
                            before_ts = cv2.getTextSize(before, font, base_scale, thickness)[0]
                            hw_ts = cv2.getTextSize(hw_text, font, base_scale * hw_scale, thickness)[0]
                            hw_tx = tx + before_ts[0]
                            hw_ty = ty
                            # Draw underline
                            underline_y = hw_ty + 4
                            cv2.line(frame, (hw_tx, underline_y), (hw_tx + hw_ts[0], underline_y), hw_color, thickness)
                            # Draw highlighted word
                            cv2.putText(frame, hw_text, (hw_tx, hw_ty), font, base_scale * hw_scale, hw_color + (255,), thickness)

        return frame

    return clip.with_effects([lambda: None]).with_make_frame(enhanced_make_frame)

# ── Watermark / Logo ───────────────────────────────────────────────────────

def add_watermark(clip, logo_path, position='bottom_right', opacity=0.15, size=(WIDTH, HEIGHT)):
    """Overlay a subtle animated watermark/logo on the entire clip."""
    if not os.path.exists(logo_path):
        return clip

    logo_img = cv2.imread(logo_path, cv2.IMREAD_UNCHANGED)
    if logo_img is None:
        return clip

    # Resize logo to small watermark
    logo_w = int(size[0] * 0.08)
    logo_h = int(logo_img.shape[0] * (logo_w / logo_img.shape[1]))
    logo_img = cv2.resize(logo_img, (logo_w, logo_h))

    has_alpha = logo_img.shape[2] == 4 if len(logo_img.shape) > 2 else False
    if not has_alpha:
        logo_img = cv2.cvtColor(logo_img, cv2.COLOR_BGR2BGRA)

    pos_map = {
        'bottom_right': (size[0] - logo_w - 20, size[1] - logo_h - 20),
        'bottom_left': (20, size[1] - logo_h - 20),
        'top_right': (size[0] - logo_w - 20, 20),
        'top_left': (20, 20),
    }
    origin = pos_map.get(position, (size[0] - logo_w - 20, size[1] - logo_h - 20))

    orig_make_frame = clip.make_frame

    def enhanced_make_frame(t):
        frame = orig_make_frame(t).copy()
        # Animate opacity: fade in first 2s, stay constant
        total_dur = getattr(clip, 'duration', 10)
        fade_progress = min(1.0, t / 2.0)
        current_opacity = opacity * fade_progress

        # Blend logo onto frame
        x1, y1 = origin
        x2, y2 = x1 + logo_w, y1 + logo_h
        overlay_alpha = logo_img[:, :, 3].astype(np.float32) / 255.0 * current_opacity
        for c in range(3):
            frame[y1:y2, x1:x2, c] = (
                frame[y1:y2, x1:x2, c].astype(np.float32) * (1 - overlay_alpha) +
                logo_img[:, :, c].astype(np.float32) * overlay_alpha
            ).astype(np.uint8)

        return frame

    return clip.with_effects([lambda: None]).with_make_frame(enhanced_make_frame)

# ── Cinematic Effects ──────────────────────────────────────────────────────

def apply_vignette(frame, strength=0.12):
    """Apply cinematic vignette (darkened corners) with smoother falloff."""
    h, w = frame.shape[:2]
    X, Y = np.meshgrid(np.arange(w), np.arange(h))
    dx = (X - w/2) / (w/2)
    dy = (Y - h/2) / (h/2)
    dist = np.sqrt(dx**2 + dy**2)
    # Smoother falloff with power curve
    vignette = 1 - strength * (dist ** 1.5)
    vignette = np.clip(vignette, 0, 1)
    for c in range(3):
        frame[:,:,c] = (frame[:,:,c].astype(np.float32) * vignette).astype(np.uint8)
    return frame

def apply_grain(frame, intensity=0.02):
    """Add subtle film grain with temporal variation via static noise."""
    h, w = frame.shape[:2]
    # Use per-frame seed based on content hash for temporal variation
    seed = int(np.sum(frame.astype(np.uint32)) & 0x7FFFFFFF) % 10000
    rng_state = np.random.RandomState(seed)
    noise = rng_state.randn(h, w, 1).astype(np.float32) * 255 * intensity
    frame = frame.astype(np.float32)
    frame[:,:,0] = np.clip(frame[:,:,0] + noise[:,:,0], 0, 255)
    frame[:,:,1] = np.clip(frame[:,:,1] + noise[:,:,0] * 0.7, 0, 255)
    frame[:,:,2] = np.clip(frame[:,:,2] + noise[:,:,0] * 0.5, 0, 255)
    return frame.astype(np.uint8)

def cinematic_post_process(clip, apply_vignette=True, apply_grain=True):
    """Wrap a clip with cinematic post-processing."""
    orig_make_frame = clip.make_frame
    def enhanced_make_frame(t):
        frame = orig_make_frame(t)
        frame = normalize_colors(frame)
        if apply_vignette:
            frame = apply_vignette(frame, 0.35)
        if apply_grain:
            frame = apply_grain(frame, 0.015)
        return frame
    return clip.with_effects([lambda: None]).with_make_frame(enhanced_make_frame)

# ── Entry Point ────────────────────────────────────────────────────────────

def main():
    if len(sys.argv) < 3:
        print("Usage: python render_engine.py <timeline.json> <output.mp4> <assets_dir> [voice.wav] [music.wav] [script.json] [logo.png]")
        sys.exit(1)
    timeline_path = sys.argv[1]
    output_path = sys.argv[2]
    assets_dir = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] not in ('', '.', '-') else None
    voice_path = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] not in ('', '.', '-') else None
    music_path = sys.argv[5] if len(sys.argv) > 5 and sys.argv[5] not in ('', '.', '-') else None
    script_path = sys.argv[6] if len(sys.argv) > 6 and sys.argv[6] not in ('', '.', '-') else None
    logo_path = sys.argv[7] if len(sys.argv) > 7 and sys.argv[7] not in ('', '.', '-') else None
    print(f"[Render] timeline={timeline_path}, output={output_path}, assets={assets_dir}, voice={voice_path}, music={music_path}")

    if not os.path.exists(timeline_path):
        print(f"Error: {timeline_path} not found")
        sys.exit(1)
    render(timeline_path, output_path, logo_path, script_path, voice_path, assets_dir, music_path)

if __name__ == "__main__":
    main()
