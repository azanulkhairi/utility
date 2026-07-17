import math
import random
import numpy as np
from PIL import Image, ImageDraw
from moviepy import VideoClip

import _manga_src.scene_illustrator as si
from _manga_src.scene_illustrator import (
    SCENE_COMPOSERS, GENERIC_SCENE, compose_library_scene,
    compose_office_scene, compose_cafe_scene, compose_classroom_scene,
    compose_bedroom_scene, compose_workspace_scene, compose_nature_scene,
    compose_river_scene, compose_beach_scene, compose_city_scene,
    compose_night_city_scene, compose_street_scene, compose_park_scene,
    compose_temple_scene, compose_traditional_village_scene,
    compose_modern_house_scene, compose_airport_scene,
    compose_train_station_scene, compose_subway_scene, compose_rooftop_scene,
    compose_museum_scene, compose_laboratory_scene, compose_startup_office_scene,
    compose_university_scene, compose_book_store_scene, compose_sky_scene,
    set_scene_seed, seeded,
    W, H,
)
from _manga_src.camera import choose_movement, MOVEMENT_PRESETS


# ═══════════════════════════════════════════════════════════════════════════════
#  THEME → COMPOSER MAP
# ═══════════════════════════════════════════════════════════════════════════════

def _resolve_composer(theme):
    """Resolve a theme name to a composer function, trying scene_illustrator
    functions and falling back to GENERIC_SCENE."""
    func_name = f"compose_{theme}_scene"
    if hasattr(si, func_name):
        return getattr(si, func_name)
    # Try common aliases
    alias_map = {
        "desert": "compose_nature_scene",
        "snow": "compose_nature_scene",
        "garden": "compose_nature_scene",
        "farm": "compose_traditional_village_scene",
        "japanese_room": "compose_temple_scene",
        "gym": "compose_workspace_scene",
        "hospital": "compose_laboratory_scene",
        "sunset": "compose_nature_scene",
        "space": "compose_sky_scene",
        "technology_grid": "compose_workspace_scene",
        "financial_dashboard": "compose_workspace_scene",
        "abstract": "GENERIC_SCENE",
    }
    if theme in alias_map:
        return getattr(si, alias_map[theme].replace("compose_", ""), GENERIC_SCENE) if alias_map[theme] == "GENERIC_SCENE" else getattr(si, alias_map[theme], GENERIC_SCENE)
    return GENERIC_SCENE

# ─── COLOR GRADES ──────────────────────────────────────────────────────────────

COLOR_GRADES = {
    "warm_orange":     ((255, 200, 150), 1.1),
    "cold_blue":       ((200, 220, 255), 0.9),
    "vintage":         ((230, 210, 180), 0.8),
    "pastel":          ((240, 230, 220), 0.7),
    "earth_tone":      ((210, 190, 160), 1.0),
    "dark_theme":      ((50, 50, 60),    0.6),
    "monochrome":      ((220, 220, 220), 0.0),
    "autumn":          ((255, 200, 150), 1.2),
    "spring":          ((220, 245, 220), 1.1),
    "cyberpunk":       ((200, 150, 255), 1.4),
    "minimal_white":   ((250, 250, 250), 0.5),
    "cream":           ((255, 245, 230), 0.8),
    "nordic":          ((210, 225, 240), 0.7),
    "japanese_style":  ((235, 225, 210), 0.9),
    "studio_lighting": ((240, 240, 245), 1.0),
    "golden_hour":     ((255, 220, 150), 1.2),
    "sunset":          ((255, 180, 150), 1.3),
    "night":           ((40, 40, 80),    0.5),
    "neon":            ((220, 180, 255), 1.3),
    "soft_gray":       ((225, 225, 225), 0.6),
}


# ═══════════════════════════════════════════════════════════════════════════════
#  COMPOSITION TRANSFORM (variasi kamera/framing)
# ═══════════════════════════════════════════════════════════════════════════════

def _apply_composition_transform(img, composition, rng):
    """
    Crop/reposition gambar berdasarkan tipe komposisi/framing.
    Memberi ilusi angle kamera berbeda tanpa mengubah fungsi composer.
    """
    if not composition or composition == "wide_landscape":
        return img

    w, h = img.size

    if composition == "close_up":
        crop_ratio = rng.uniform(0.35, 0.50)
        cx, cy = w // 2 + rng.randint(-100, 100), h // 2 + rng.randint(-50, 50)
        cw, ch = int(w * crop_ratio), int(h * crop_ratio)
        x1 = max(0, min(w - cw, cx - cw // 2))
        y1 = max(0, min(h - ch, cy - ch // 2))
        return img.crop((x1, y1, x1 + cw, y1 + ch)).resize((w, h), Image.LANCZOS)

    elif composition == "medium_shot":
        crop_ratio = rng.uniform(0.60, 0.75)
        cx = w // 2 + rng.randint(-60, 60)
        cw, ch = int(w * crop_ratio), int(h * crop_ratio)
        y_off = rng.randint(0, 60)
        x1 = max(0, min(w - cw, cx - cw // 2))
        y1 = max(0, min(h - ch, y_off))
        return img.crop((x1, y1, x1 + cw, y1 + ch)).resize((w, h), Image.LANCZOS)

    elif composition == "top_view":
        crop_ratio = rng.uniform(0.55, 0.70)
        cw, ch = int(w * crop_ratio), int(h * crop_ratio)
        x1 = max(0, w // 2 - cw // 2 + rng.randint(-80, 80))
        y1 = max(0, h // 4)
        return img.crop((x1, y1, x1 + cw, y1 + ch)).resize((w, h), Image.LANCZOS)

    elif composition == "low_angle":
        # Crop bottom portion lebih besar — ilusi melihat ke atas
        crop_ratio = rng.uniform(0.60, 0.75)
        ch = int(h * crop_ratio)
        y1 = rng.randint(0, int(h * 0.15))
        return img.crop((0, y1, w, y1 + ch)).resize((w, h), Image.LANCZOS)

    elif composition == "high_angle":
        crop_ratio = rng.uniform(0.60, 0.75)
        ch = int(h * crop_ratio)
        y1 = rng.randint(int(h * 0.25), int(h * 0.40))
        return img.crop((0, y1, w, y1 + ch)).resize((w, h), Image.LANCZOS)

    elif composition == "rule_of_third":
        # Geser fokus ke titik rule-of-thirds
        offset_x = rng.randint(60, 150) * (1 if rng.random() > 0.5 else -1)
        offset_y = rng.randint(30, 80) * (1 if rng.random() > 0.5 else -1)
        crop_ratio = rng.uniform(0.65, 0.80)
        cw, ch = int(w * crop_ratio), int(h * crop_ratio)
        cx = w // 2 + offset_x
        cy = h // 2 + offset_y
        x1 = max(0, min(w - cw, cx - cw // 2))
        y1 = max(0, min(h - ch, cy - ch // 2))
        return img.crop((x1, y1, x1 + cw, y1 + ch)).resize((w, h), Image.LANCZOS)

    elif composition == "asymmetric":
        offset_x = rng.randint(120, 250) * (1 if rng.random() > 0.5 else -1)
        crop_ratio = rng.uniform(0.55, 0.70)
        cw, ch = int(w * crop_ratio), int(h * crop_ratio)
        cx = w // 2 + offset_x
        x1 = max(0, min(w - cw, cx - cw // 2))
        y1 = rng.randint(0, max(0, h - ch))
        return img.crop((x1, y1, x1 + cw, y1 + ch)).resize((w, h), Image.LANCZOS)

    elif composition == "isometric":
        # Perspektif isometric — crop landscape
        crop_ratio = rng.uniform(0.70, 0.85)
        cw, ch = int(w * crop_ratio), int(h * crop_ratio * 0.6)
        x1 = (w - cw) // 2 + rng.randint(-40, 40)
        y1 = int(h * 0.15) + rng.randint(0, 40)
        return img.crop((x1, y1, x1 + cw, y1 + ch)).resize((w, h), Image.LANCZOS)

    return img


# ═══════════════════════════════════════════════════════════════════════════════
#  ATMOSPHERE OVERLAY (efek partikel)
# ═══════════════════════════════════════════════════════════════════════════════

def _apply_atmosphere_overlay(img, atmosphere, t, duration, rng):
    """Tambahkan efek partikel/atmosfer di atas gambar."""
    if not atmosphere or atmosphere == "sunny":
        return img

    draw = ImageDraw.Draw(img, "RGBA")
    progress = t / duration if duration > 0 else 0

    if atmosphere == "cloudy":
        for i in range(8):
            cx = int((i * 250 + t * 15 * (0.5 + i * 0.1)) % (W + 400)) - 200
            cy = int(100 + rng.randint(-30, 30) + 20 * math.sin(t * 0.05 + i))
            for r in (60, 50, 40):
                draw_ellipse_fast(draw, cx - r, cy - r // 2, cx + r, cy + r // 2,
                                  fill=(220, 220, 230, 40))

    elif atmosphere == "fog":
        for i in range(20):
            fx = int((rng.randint(0, W) + t * rng.uniform(5, 15) * (0 if rng.random() > 0.5 else 1)) % W)
            fy = int(H * rng.uniform(0.2, 0.8))
            fr = rng.randint(80, 250)
            fog_a = rng.randint(5, 15)
            draw_ellipse_fast(draw, fx - fr, fy - fr // 2, fx + fr, fy + fr // 2,
                              fill=(200, 210, 220, fog_a))

    elif atmosphere == "rain":
        angle = 0.1
        for i in range(rng.randint(30, 60)):
            rx = int((i * 37 + t * 300 + rng.randint(-10, 10)) % W)
            ry = int((t * 400 + i * 23 + rng.randint(-20, 20)) % H)
            rlen = rng.randint(15, 30)
            draw.line([(rx, ry), (rx + int(angle * rlen), ry + rlen)],
                      fill=(180, 200, 230, rng.randint(40, 100)), width=1)

    elif atmosphere == "snow":
        for i in range(rng.randint(20, 40)):
            sx = int((i * 47 + t * 30 + rng.randint(-15, 15)) % W)
            sy = int((t * 60 + i * 31 + progress * H * 0.5) % H)
            sr = rng.randint(2, 5)
            draw_ellipse_fast(draw, sx - sr, sy - sr, sx + sr, sy + sr,
                              fill=(255, 255, 255, rng.randint(100, 200)))

    elif atmosphere == "morning":
        i = 0
        for y in range(H // 4, H // 2, 2):
            ratio = (y - H // 4) / (H // 4)
            r = int(40 * (1 - ratio))
            g = int(60 * (1 - ratio))
            b = int(80 * (1 - ratio))
            draw.line([(0, y), (W, y)], fill=(r, g, b, 20))

    elif atmosphere == "windy":
        for i in range(rng.randint(10, 20)):
            lx = int((i * 80 + t * 50) % W)
            ly = rng.randint(int(H * 0.15), int(H * 0.85))
            ll = rng.randint(20, 60)
            draw.line([(lx, ly), (lx + ll, ly - rng.randint(5, 15))],
                      fill=(180, 200, 200, rng.randint(15, 40)), width=1)

    elif atmosphere == "storm":
        for i in range(rng.randint(40, 80)):
            sx = int((i * 31 + t * 350 + rng.randint(-20, 20)) % W)
            sy = int((t * 500 + i * 17 + rng.randint(-30, 30)) % H)
            draw.line([(sx, sy), (sx + 3, sy + rng.randint(20, 40))],
                      fill=(160, 180, 210, rng.randint(30, 80)), width=1)
        if rng.random() > 0.7:
            fx = int(rng.randint(0, W))
            for r in range(50, 200, 10):
                draw_ellipse_fast(draw, fx - r, -r - 20, fx + r, 20,
                                  fill=(255, 255, 255, max(0, 60 - r // 4)))

    elif atmosphere == "moonlight":
        mx = rng.randint(200, W - 200)
        my = rng.randint(80, 250)
        draw_ellipse_fast(draw, mx - 30, my - 30, mx + 30, my + 30,
                          fill=(220, 230, 255, 180))
        for r in (40, 60, 80, 100):
            draw_ellipse_fast(draw, mx - r, my - r, mx + r, my + r,
                              fill=(200, 210, 255, max(0, 25 - r // 4)))

    return img


def draw_ellipse_fast(draw, x1, y1, x2, y2, fill=None, outline=None, width=1):
    draw.ellipse([x1, y1, x2, y2], fill=fill, outline=outline, width=width)


# ═══════════════════════════════════════════════════════════════════════════════
#  MOTION EFFECT OVERLAY
# ═══════════════════════════════════════════════════════════════════════════════

def _apply_motion_effect(img, motion_effect, t, duration, rng):
    """Efek motion ringan di atas scene."""
    if not motion_effect or motion_effect == "none":
        return img
    draw = ImageDraw.Draw(img, "RGBA")
    progress = t / duration if duration > 0 else 0

    if motion_effect == "floating_leaves":
        for i in range(rng.randint(4, 8)):
            lx = int((i * 97 + t * 20 + rng.randint(-20, 20)) % W)
            ly = int((t * 30 + i * 43 + 50 * math.sin(t + i)) % H)
            draw.text((lx, ly), "\u2022", fill=(80, 160, 80, rng.randint(80, 160)))

    elif motion_effect == "moving_clouds":
        pass  # Already handled in composition

    elif motion_effect == "birds":
        for i in range(rng.randint(2, 5)):
            bx = int((i * 113 + t * 40 + rng.randint(-30, 30)) % W)
            by = int(rng.randint(80, 250) + 20 * math.sin(t * 0.5 + i))
            draw.line([(bx - 5, by), (bx, by - 3), (bx + 5, by)],
                      fill=(60, 60, 60, rng.randint(100, 200)), width=2)

    elif motion_effect == "light_rays":
        cx = W // 2 + int(100 * math.sin(t * 0.1))
        cy = int(H * 0.2)
        for i in range(rng.randint(4, 8)):
            angle = i * math.pi / rng.randint(3, 5) + t * 0.1
            for dist in range(100, 500, 50):
                rx = int(cx + math.cos(angle) * dist)
                ry = int(cy + math.sin(angle) * dist * 0.5)
                draw_ellipse_fast(draw, rx - 2, ry - 2, rx + 2, ry + 2,
                                  fill=(255, 220, 100, max(0, 40 - dist // 20)))

    elif motion_effect == "fireflies":
        for i in range(rng.randint(8, 15)):
            fx = int((i * 67 + t * 10 + rng.randint(-10, 10)) % W)
            fy = int((t * 5 + i * 29 + 30 * math.sin(t + i * 0.7)) % H)
            glow = int(150 + 80 * math.sin(t * 2 + i))
            draw_ellipse_fast(draw, fx - 3, fy - 3, fx + 3, fy + 3,
                              fill=(200, 255, 200, glow))

    elif motion_effect == "falling_petals":
        for i in range(rng.randint(5, 10)):
            px = int((i * 53 + t * 25 + rng.randint(-15, 15)) % W)
            py = int((t * 40 + i * 37 + 20 * math.sin(t * 0.7 + i)) % H)
            color = (rng.randint(200, 255), rng.randint(100, 180), rng.randint(120, 200))
            draw_ellipse_fast(draw, px - 2, py - 2, px + 2, py + 2,
                              fill=(color[0], color[1], color[2], rng.randint(100, 180)))

    elif motion_effect == "particles":
        for i in range(rng.randint(10, 20)):
            px = int((i * 71 + t * 15 + rng.randint(-20, 20)) % W)
            py = int((t * 10 + i * 19 + 40 * math.sin(t * 0.3 + i * 0.5)) % H)
            draw_ellipse_fast(draw, px - 1, py - 1, px + 1, py + 1,
                              fill=(255, 255, 255, rng.randint(50, 120)))

    return img


# ═══════════════════════════════════════════════════════════════════════════════
#  CORE RENDER FUNCTIONS
# ═══════════════════════════════════════════════════════════════════════════════

def _get_composer(plan):
    theme = getattr(plan, "visual_theme", None)
    if theme:
        composer = _resolve_composer(theme)
        if composer != GENERIC_SCENE:
            return composer
    text = plan.text_content or ""
    if text:
        try:
            return _get_composer_from_text(text)
        except Exception:
            pass
    return GENERIC_SCENE


def _get_composer_from_text(text):
    text_lower = text.lower()
    for kw in sorted(SCENE_COMPOSERS, key=len, reverse=True):
        if kw in text_lower:
            return SCENE_COMPOSERS[kw]
    return GENERIC_SCENE


def _apply_color_grade(img, palette_name):
    if not palette_name or palette_name not in COLOR_GRADES:
        return img
    tint, _sat_boost = COLOR_GRADES[palette_name]
    arr = np.array(img, dtype=np.float32)
    tint_arr = np.array(tint, dtype=np.float32)
    arr = arr * (tint_arr / 255.0)
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    return Image.fromarray(arr, "RGB")


def _make_scene_frame(composer, t, zoom=1.0, pan_x=0, pan_y=0,
                      palette=None, composition=None, atmosphere=None,
                      motion_effect=None, duration=5.0, rng=None,
                      base_img=None):
    if rng is None:
        rng = random.Random(0)

    if base_img is not None:
        img = base_img.copy()
    else:
        img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img, "RGBA")
        composer(draw, t, 255)

    # Camera pan/zoom
    if zoom != 1.0 or pan_x != 0 or pan_y != 0:
        frame_w = int(W / zoom)
        frame_h = int(H / zoom)
        if frame_w < 1:
            frame_w = 1
        if frame_h < 1:
            frame_h = 1
        x_center = W // 2 + pan_x
        y_center = H // 2 + pan_y
        x1 = max(0, min(W - frame_w, int(x_center - frame_w // 2)))
        y1 = max(0, min(H - frame_h, int(y_center - frame_h // 2)))
        cropped = img.crop((x1, y1, x1 + frame_w, y1 + frame_h))
        img = cropped.resize((W, H), Image.LANCZOS)

    result = img.convert("RGB")

    # Color grade
    if palette:
        result = _apply_color_grade(result, palette)

    # Composition transform (variasi kamera/framing)
    if composition:
        result = _apply_composition_transform(result, composition, rng)

    return result


def _get_movement_params(plan, scene_index):
    cam_movement = getattr(plan, "camera_movement", None)
    if cam_movement and cam_movement in MOVEMENT_PRESETS:
        return MOVEMENT_PRESETS[cam_movement]
    movement_name = choose_movement("broll", scene_index)
    return MOVEMENT_PRESETS.get(movement_name, MOVEMENT_PRESETS["slow-zoom-in"])


def make_fallback_pil(plan=None, vis_description=None):
    if plan:
        composer = _get_composer(plan)
        palette = getattr(plan, "color_palette", None)
    else:
        composer = GENERIC_SCENE if vis_description else GENERIC_SCENE
        palette = None
    try:
        img = _make_scene_frame(composer, 0, palette=palette)
        if img.size == (W, H):
            return img
    except Exception:
        pass
    return _make_scene_frame(GENERIC_SCENE, 0)


def _generate_sdxl_base(plan, scene_index):
    vis_description = getattr(plan, "vis_description", "") or getattr(plan, "text_content", "")
    key = f"sdxl_{scene_index}_{hash(vis_description)}"
    cache_dir = Path(__file__).parent.parent / "output" / "_sdxl_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_path = cache_dir / f"{key}.png"

    if cache_path.exists():
        img = Image.open(cache_path).convert("RGBA")
        if img.size == (W, H):
            return img

    try:
        from _manga_src.image_generator import generate_from_plan
        img = generate_from_plan(plan, seed=scene_index)
        img = img.convert("RGBA").resize((W, H), Image.LANCZOS)
        img.save(cache_path, "PNG")
        return img
    except Exception as e:
        print(f"[SDXL] Fallback to procedural: {e}")
        return None


def make_fallback_clip(duration, plan=None, scene_index=0, use_sdxl=False, size=None):
    if plan is None:
        plan = type("obj", (object,), {
            "text_content": "", "visual_theme": None,
            "color_palette": None, "camera_movement": None,
            "composition": "wide_landscape", "atmosphere": None,
            "motion_effect": None,
        })()

    # Seed the scene for deterministic randomness
    set_scene_seed(scene_index)
    rng = seeded("fallback")

    composer = _get_composer(plan)
    palette = getattr(plan, "color_palette", None)
    composition = getattr(plan, "composition", "wide_landscape")
    atmosphere = getattr(plan, "atmosphere", None)
    motion_effect = getattr(plan, "motion_effect", None)
    params = _get_movement_params(plan, scene_index)

    base_img = None
    if use_sdxl:
        base_img = _generate_sdxl_base(plan, scene_index)

    def make_frame(t):
        progress = t / duration if duration > 0 else 0
        progress = min(max(progress, 0), 1)

        zoom_start, zoom_end = params["zoom"]
        pan_x_start, pan_x_end = params["pan_x"]
        pan_y_start, pan_y_end = params["pan_y"]

        zoom = zoom_start + (zoom_end - zoom_start) * progress
        pan_x = int(pan_x_start + (pan_x_end - pan_x_start) * progress)
        pan_y = int(pan_y_start + (pan_y_end - pan_y_start) * progress)

        # Seed again each frame so random positions are identical across frames
        set_scene_seed(scene_index)
        frame_rng = seeded("frame")

        img = _make_scene_frame(composer, t, zoom, pan_x, pan_y,
                                palette=palette, composition=composition,
                                atmosphere=atmosphere, motion_effect=motion_effect,
                                duration=duration, rng=frame_rng,
                                base_img=base_img)

        # Atmosphere overlay (particle effects)
        if atmosphere:
            _apply_atmosphere_overlay(img, atmosphere, t, duration, frame_rng)

        # Motion effect overlay
        if motion_effect and motion_effect != "none":
            _apply_motion_effect(img, motion_effect, t, duration, frame_rng)

        if size is not None and tuple(img.size) != tuple(size):
            img = img.resize(size, Image.LANCZOS)
        return np.array(img)

    return VideoClip(make_frame, duration=duration)


def make_sdxl_clip(duration, plan=None, scene_index=0):
    return make_fallback_clip(duration, plan=plan, scene_index=scene_index, use_sdxl=True)
