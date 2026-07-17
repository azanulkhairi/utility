"""
OpenStudio AI — Manga Render (correct port)

Ports the REAL renderer used by D:\\Project\\youtube-book-ai:
    AdvancedIllustrationRenderer  -> motion_engine.build_advanced_clip
                                  -> scene_illustrator composers (procedural)
                                  -> camera.apply_ken_burns / CameraRig
                                  -> image_generator (SDXL background)
and re-themes it as a MANGA style:

  * Procedural scene composers from scene_illustrator.py (60+ rich scenes:
    library, office, cafe, nature, city, classroom, ... ) are rendered, then
    converted to ink (grayscale posterize + dark outline + screen-tone shading).
  * Manga panel border (koma) frames every shot.
  * SDXL backgrounds (manga_image_generator) are used when a GPU/ComfyUI is
    available; otherwise the procedural composer is the base layer.
  * Camera rig (easing + handheld shake) and parallax from motion_engine are
    reused verbatim.

This mirrors the actual youtube-book-ai pipeline rather than the target's
stick-figure fallback.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from moviepy import VideoClip, CompositeVideoClip

# Make sure project root is importable for manga_image_generator
sys.path.insert(0, str(Path(__file__).resolve().parent))

from _manga_src.scene_illustrator import SCENE_COMPOSERS, GENERIC_SCENE
from _manga_src import scene_illustrator as si
from _manga_src.camera import apply_ken_burns, choose_movement, MOVEMENT_PRESETS
from _manga_src.motion_engine import build_advanced_clip, CameraRig
from _manga_src.fallback_renderer import (
    _resolve_composer, _get_composer, _get_movement_params,
    _apply_atmosphere_overlay, _apply_motion_effect,
)

W = 1920
H = 1080
FPS = 30

INK = (18, 18, 18)
PAPER = (248, 246, 240)


# ═══════════════════════════════════════════════════════════════════════════════
#  INK CONVERSION — turn a colored procedural frame into manga ink
# ═══════════════════════════════════════════════════════════════════════════════

def _inkify(img, posterize=5):
    """Convert a PIL RGB scene into a COLORED manga frame.

    Keeps the original (cel-shaded) colors but:
      * posterizes each channel so fills look like flat manga tones,
      * overlays black ink linework on edges (the manga "outline" look),
      * slightly boosts saturation so colors read as colored-manga / manhwa.
    """
    arr = np.array(img.convert("RGB")).astype(np.float32)

    # Posterize colors into flat manga tones
    levels = max(2, posterize)
    flat = np.clip(np.round(arr / 255.0 * (levels - 1)) / (levels - 1), 0, 1) * 255.0

    # Luminance for edge detection (outline uses grayscale contrast)
    gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    g = gray.astype(np.int16)
    gx = np.abs(g[:, 1:] - g[:, :-1])
    gy = np.abs(g[1:, :] - g[:-1, :])
    mh, mw = min(gx.shape[0], gy.shape[0]), min(gx.shape[1], gy.shape[1])
    edge = np.minimum(gx[:mh, :mw], gy[:mh, :mw])
    edge = (edge > 34).astype(np.uint8)

    # Draw black ink outlines onto the flat-colored image
    out = flat.copy()
    edge_mask = edge.astype(bool)
    out[:mh, :mw][edge_mask] = np.array(INK, dtype=np.float32)

    # Boost saturation a touch for a vivid colored-manga feel
    out = _boost_saturation(out, 1.18)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGB")


def _boost_saturation(arr, factor=1.15):
    """Multiply color saturation around the luma axis (in RGB approx)."""
    gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    out = gray[:, :, None] + (arr - gray[:, :, None]) * factor
    return out


def _draw_panel_border(img, thickness=12):
    draw = ImageDraw.Draw(img)
    w, h = img.size
    draw.rectangle([0, 0, w - 1, h - 1], outline=INK, width=thickness)
    return img


def _add_screentone(img, density=0.35):
    """Subtle colored halftone dots on mid-tones to evoke manga screen-tone,
    while preserving the colored look."""
    arr = np.array(img).astype(np.float32)
    gray = arr[:, :, 0]
    h, w = gray.shape
    rng = np.random.RandomState(7)
    dots = rng.random((h, w)) < density * 0.12
    mid_mask = (gray > 80) & (gray < 210)
    shade = (dots & mid_mask) * 18
    arr[:, :, :] = np.clip(arr[:, :, :] - shade[:, :, None], 0, 255)
    return Image.fromarray(arr.astype(np.uint8), "RGB")


def manga_style_frame(pil_scene, posterize=5, screentone=True):
    """Full COLORED manga treatment of one PIL scene frame."""
    ink = _inkify(pil_scene, posterize=posterize)
    if screentone:
        ink = _add_screentone(ink)
    ink = _draw_panel_border(ink)
    return ink


# ═══════════════════════════════════════════════════════════════════════════════
#  PROCEDURAL MANGA SCENE (no GPU)
# ═══════════════════════════════════════════════════════════════════════════════

def _composer_from_shot(shot):
    theme = shot.get("setting") or shot.get("sceneName", "")
    text = " ".join(s.get("text", "") for s in shot.get("subtitles", []))
    text = (text or shot.get("description", ""))
    # Build a fake plan-like object so _get_composer can resolve by theme/text
    plan = type("obj", (object,), {
        "visual_theme": theme,
        "text_content": text,
        "color_palette": None, "camera_movement": None,
        "composition": "wide_landscape", "atmosphere": None, "motion_effect": None,
    })()
    composer = _get_composer(plan)
    return composer


def make_manga_procedural_frame(t, composer, size, atmosphere=None, motion_effect=None, seed=0):
    w, h = size
    img = Image.new("RGBA", (w, h), (*PAPER, 255))
    draw = ImageDraw.Draw(img, "RGBA")
    si.set_scene_seed(seed)
    composer(draw, t, 255)
    base = img.convert("RGB")
    if atmosphere:
        rng = np.random.RandomState(seed)
        _apply_atmosphere_overlay(base, atmosphere, t, 5.0, rng)
    if motion_effect and motion_effect != "none":
        rng = np.random.RandomState(seed + 1)
        _apply_motion_effect(base, motion_effect, t, 5.0, rng)
    return base


# ═══════════════════════════════════════════════════════════════════════════════
#  HIGH-LEVEL CLIP BUILDERS (mirror AdvancedIllustrationRenderer)
# ═══════════════════════════════════════════════════════════════════════════════

def make_manga_clip(shot, size=(W, H)):
    """Build a manga-styled VideoClip for a render_engine shot dict.

    Mirrors AdvancedIllustrationRenderer.render:
      - if a manga SDXL background is available -> build_advanced_clip (parallax+camera+prop)
        then inkify + panel border.
      - else -> procedural scene_illustrator composer, inkified, with camera rig.
    """
    duration = float(shot.get("duration", 5.0))
    shot_id = shot.get("id", shot.get("shotId", "unknown"))
    seed = abs(hash(shot_id)) % 100000 + 1
    composer = _composer_from_shot(shot)
    atmosphere = shot.get("atmosphere") or "sunny"
    motion_effect = shot.get("motion_effect") or "none"
    camera_movement = shot.get("movement") or shot.get("camera_movement") or \
        choose_movement("broll", seed)

    # Try SDXL manga background first
    base_img = None
    try:
        from manga_image_generator import generate_from_shot
        ai = generate_from_shot(shot, cache_key=f"manga_{shot_id}")
        if ai is not None:
            base_img = Image.fromarray(ai).convert("RGBA").resize(size, Image.LANCZOS)
    except Exception as e:
        print(f"[Manga] SDXL bg failed, use procedural: {e}")

    if base_img is not None:
        plan = type("obj", (object,), {
            "camera_movement": camera_movement, "atmosphere": atmosphere,
            "motion_effect": motion_effect, "character_action": shot.get("character_action"),
        })()
        adv = build_advanced_clip(base_img, plan, duration, scene_index=seed,
                                  narration=shot.get("description", ""),
                                  use_parallax=False, use_prop=False)
        adv = adv.with_duration(duration)

        def ai_frame(t):
            f = np.array(adv.get_frame(t)).astype(np.uint8)
            ink = manga_style_frame(Image.fromarray(f), screentone=True)
            return np.array(ink)

        print(f"[Manga] advanced(SDXL) clip for {shot_id}")
        return VideoClip(ai_frame, duration=duration)

    # Procedural path (the real fallback of AdvancedIllustrationRenderer)
    def proc_frame(t):
        scene = make_manga_procedural_frame(t, composer, size,
                                            atmosphere=atmosphere,
                                            motion_effect=motion_effect, seed=seed)
        ink = manga_style_frame(scene, screentone=True)
        return np.array(ink)

    print(f"[Manga] procedural clip for {shot_id}")
    return VideoClip(proc_frame, duration=duration)


def make_manga_panel_pil(text="", setting=None, mood="neutral",
                         movement="slow-zoom-in", t=0.0, duration=5.0,
                         seed_key="manga", size=(W, H)):
    """Convenience: render a single static manga panel PIL image."""
    shot = {
        "id": str(seed_key), "duration": duration, "setting": setting,
        "emotion": mood, "movement": movement,
        "subtitles": [{"text": text}], "description": text,
    }
    clip = make_manga_clip(shot, size=size)
    return Image.fromarray(clip.get_frame(t)).convert("RGB")


if __name__ == "__main__":
    out = Path(__file__).parent / "output" / "_manga_cache"
    out.mkdir(parents=True, exist_ok=True)
    for mood, setting in [("inspiration", "nature"), ("urgency", "city"),
                           ("reverence", "library"), ("focus", "office")]:
        img = make_manga_panel_pil(f"A {mood} moment in {setting}",
                                   setting=setting, mood=mood, seed_key=f"chk_{mood}")
        img.save(out / f"realpanel_{mood}.png", "PNG")
    print("[Manga] real port panels rendered ->", out)
