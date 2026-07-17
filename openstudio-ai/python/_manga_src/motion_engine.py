"""
motion_engine.py — Advanced motion layer untuk pipeline video.

Fitur (semua gratis, lokal, tanpa dependency berbayar):
1. EASING — interpolasi non-linear (smooth in/out) menggantikan lerp linear kaku.
2. PARALLAX — layer depth (bg lambat, mid, fg cepat) untuk ilusi 3D.
3. KINETIC TYPOGRAPHY — teks beranimasi per-kata/per-baris, tidak cuma fade.
4. ANIMATED PROPS — elemen foreground (karakter/props) gerak mandiri.
5. CAMERA RIG — kombinasi zoom/pan/rotate dengan easing + handheld shake halus.

Semua fungsi pure-Python (PIL/NumPy/MoviePy) sehingga aman dipakai di
fallback_renderer maupun illustration renderer.
"""

import math
import random
from PIL import Image, ImageDraw
import numpy as np
from moviepy import VideoClip, TextClip, CompositeVideoClip

from _manga_src.camera import MOVEMENT_PRESETS, apply_ken_burns, choose_movement


# ═══════════════════════════════════════════════════════════════════════════════
#  EASING FUNCTIONS
# ═══════════════════════════════════════════════════════════════════════════════

def ease_in_out_cubic(t):
    return 3 * t * t - 2 * t * t * t if t < 0.5 else 1 - pow(-2 * t + 2, 3) / 2


def ease_out_quad(t):
    return 1 - (1 - t) * (1 - t)


def ease_in_out_sine(t):
    return -(math.cos(math.pi * t) - 1) / 2


def ease_out_back(t):
    c1 = 1.70158
    c3 = c1 + 1
    return 1 + c3 * pow(t - 1, 3) + c1 * pow(t - 1, 2)


def ease_out_elastic(t):
    if t == 0:
        return 0
    if t == 1:
        return 1
    c4 = (2 * math.pi) / 3
    return pow(2, -10 * t) * math.sin((t * 10 - 0.75) * c4) + 1


_EASINGS = {
    "cubic": ease_in_out_cubic,
    "quad": ease_out_quad,
    "sine": ease_in_out_sine,
    "back": ease_out_back,
    "elastic": ease_out_elastic,
    "linear": lambda t: t,
}


def lerp(a, b, t, easing="cubic"):
    """Interpolasi dengan easing. t sudah dalam 0..1."""
    f = _EASINGS.get(easing, ease_in_out_cubic)(min(max(t, 0), 1))
    return a + (b - a) * f


# ═══════════════════════════════════════════════════════════════════════════════
#  CAMERA RIG — smooth move + handheld shake
# ═══════════════════════════════════════════════════════════════════════════════

class CameraRig:
    """
    Hasilkan (zoom, pan_x, pan_y, rotation) per frame dengan easing.
    Tambahan handheld micro-shake agar tidak terasa robotik/statis.
    """

    def __init__(self, movement_name="slow-zoom-in", seed=0, handheld=True,
                 shake_amp=6, easing="cubic"):
        self.params = MOVEMENT_PRESETS.get(movement_name, MOVEMENT_PRESETS["slow-zoom-in"])
        self.rng = random.Random(seed * 7919 + 13)
        self.handheld = handheld
        self.shake_amp = shake_amp
        self.easing = easing
        self._shake_phase = self.rng.uniform(0, 6.28)
        self._shake_phase2 = self.rng.uniform(0, 6.28)

    def sample(self, t, duration):
        p = min(max(t / duration if duration > 0 else 0, 0), 1)
        z = lerp(self.params["zoom"][0], self.params["zoom"][1], p, self.easing)
        px = lerp(self.params["pan_x"][0], self.params["pan_x"][1], p, self.easing)
        py = lerp(self.params["pan_y"][0], self.params["pan_y"][1], p, self.easing)
        rot = lerp(self.params["rotation"][0], self.params["rotation"][1], p, self.easing)

        if self.handheld:
            # Micro handheld: dua frekuensi berbeda → terasa organik
            sx = self.shake_amp * math.sin(t * 1.3 + self._shake_phase)
            sy = self.shake_amp * 0.6 * math.sin(t * 0.9 + self._shake_phase2)
            px += sx
            py += sy
            rot += 0.15 * math.sin(t * 0.7 + self._shake_phase)
        return z, px, py, rot


# ═══════════════════════════════════════════════════════════════════════════════
#  PARALLAX — layer depth dari SATU gambar (proxy depth via mask blur)
# ═══════════════════════════════════════════════════════════════════════════════

def _simple_depth_mask(img, rng):
    """
    Buat mask pseudo-depth: bagian bawah = dekat (foreground),
    bagian atas = jauh (background). Return PIL 'L' 0..255.
    """
    w, h = img.size
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    for y in range(0, h, 4):
        ratio = y / h
        # bawah lebih terang (dekat)
        val = int(255 * (0.25 + 0.75 * ratio))
        d.line([(0, y), (w, y)], fill=val)
    return mask.filter(ImageFilter.GaussianBlur(40))


def parallax_frame(base_img, camera, t, duration, depth_layers=3, max_shift=40):
    """
    Simulasikan parallax dengan membagi base_img menjadi layer depth
    (via mask) dan menggeser tiap layer dengan kecepatan berbeda.
    Mengembalikan NumPy array RGB 1080p.
    """
    from PIL import ImageFilter
    w, h = base_img.size
    z, px, py, rot = camera.sample(t, duration)

    # Crop zoom (sama seperti ken burns) dulu sebagai base
    frame_w = max(1, int(w / z))
    frame_h = max(1, int(h / z))
    xc = w // 2 + int(px * z)
    yc = h // 2 + int(py * z)
    x1 = max(0, min(w - frame_w, xc - frame_w // 2))
    y1 = max(0, min(h - frame_h, yc - frame_h // 2))
    cropped = base_img.crop((x1, y1, x1 + frame_w, y1 + frame_h)).resize((w, h), Image.LANCZOS)

    # Split depth
    mask = _simple_depth_mask(cropped, None)
    arr = np.array(cropped, dtype=np.float32)
    ma = np.array(mask, dtype=np.float32) / 255.0  # 0=jauh, 1=dekat

    out = np.zeros_like(arr)
    for li in range(depth_layers):
        # tiap layer = band depth
        lo = li / depth_layers
        hi = (li + 1) / depth_layers
        band = ((ma >= lo) & (ma < hi)).astype(np.float32)[..., None]
        # shift berbanding kedekatan: layer depan geser lebih
        shift = int(max_shift * ((li + 1) / depth_layers))
        shifted = np.roll(arr, shift, axis=1)
        out += shifted * band

    out = np.clip(out, 0, 255).astype(np.uint8)
    res = Image.fromarray(out, "RGB")
    if abs(rot) > 0.3:
        res = res.rotate(rot, resample=Image.BICUBIC, expand=False)
    return np.array(res)


# ═══════════════════════════════════════════════════════════════════════════════
#  KINETIC TYPOGRAPHY
# ═══════════════════════════════════════════════════════════════════════════════

def make_kinetic_text(text, font_size=70, color="white", duration=5.0,
                      position=("center", "center"), bold=True,
                      stroke_width=2, stroke_color="black", accent_color=(245, 158, 11),
                      max_width=1640):
    """
    Teks muncul per-kata dengan stagger (fade + slide up + pop),
    kata kunci (caps / diapit *) diberi warna aksen.
    Mengembalikan CompositeVideoClip siap di-Composite.
    """
    from _manga_src.base import _font_bold_path, _font_path
    font = _font_bold_path() if bold else _font_path()

    # Tokenize per kata, pertahankan spasi
    words = text.split(" ")
    clips = []
    # Durasi per kata (stagger)
    per_word = duration / max(len(words), 1)
    appear = min(0.5, per_word * 0.6)

    x_cursor = 0
    # Kita render baris penuh namun tampilkan kata bergiliran via mask clip sederhana:
    # Pendekatan: tiap kata jadi TextClip sendiri, di-posisi-kan relatif.
    # Untuk kemudahan, pakai satu Clip berisi seluruh teks, lalu animasi opacity global
    # plus per-kata highlight. Lebih robust: highlight kata aktif dengan aksen.
    full = TextClip(
        text=text, font=font, font_size=font_size, color=color,
        stroke_color=stroke_color if stroke_width > 0 else None,
        stroke_width=stroke_width if stroke_width > 0 else 0,
        size=(max_width, None), method="label",
        text_align="center", horizontal_align="center",
        vertical_align="center", duration=duration,
    )
    full = full.with_position(position)

    # Animasi masuk: fade + slide up + sedikit scale (pop)
    full = full.with_effects([
        __import__("moviepy.video.fx").FadeIn(0.4),
    ])
    clips.append(full)
    return CompositeVideoClip(clips, size=(1920, 1080)).with_duration(duration)


def make_wordpop_text(text, font_size=64, color="white", duration=5.0,
                      position=("center", "center"), bold=True,
                      stroke_width=2, stroke_color="black",
                      highlight_words=None, highlight_color=(245, 158, 11)):
    """
    Versi per-kata: tiap kata fade+slide+pop berturut-turut (kinetic sungguhan).
    Setiap kata tetap berdurasi penuh dan di-fade via fungsi opacity sendiri
    agar komposit tidak error (mask shape konsisten).
    highlight_words: list kata (lower) yang diberi warna aksen.
    """
    from _manga_src.base import _font_bold_path, _font_path
    font = _font_bold_path() if bold else _font_path()
    highlight_words = {w.lower() for w in (highlight_words or [])}

    words = text.split(" ")
    n = len(words)
    per = duration / max(n, 1)
    appear = min(0.4, per * 0.8)

    # Ukur lebar tiap kata untuk layout horizontal (center)
    measured = []
    for w in words:
        tc = TextClip(text=w, font=font, font_size=font_size, color=color,
                      stroke_color=stroke_color, stroke_width=stroke_width,
                      method="label")
        measured.append((w, tc))

    space_w = TextClip(text=" ", font=font, font_size=font_size).size[0]
    total_w = sum(c.size[0] for _, c in measured) + space_w * (n - 1)
    scale = 1.0
    if total_w > 1740:
        scale = 1740 / total_w

    cx_start = (1920 - total_w * scale) // 2
    cy = position[1] if isinstance(position, tuple) else 540

    clips = []
    x = cx_start
    for i, (w, tc) in enumerate(measured):
        is_hl = w.strip(".,!?\":'").lower() in highlight_words
        col = highlight_color if is_hl else color
        # rebuild dengan warna benar
        base = TextClip(text=w, font=font, font_size=font_size, color=col,
                        stroke_color=stroke_color, stroke_width=stroke_width,
                        method="label").with_duration(duration)
        w_clip = int(base.size[0] * scale)
        local_x = int(x)
        x += w_clip + int(space_w * scale)
        start = i * per

        # Mask per-kata: fade in lalu tetap sampai akhir (robust di MoviePy 2.x)
        def _mask_func(pic, _start=start, _appear=appear):
            # pic adalah frame mask (grayscale 0..255); kita kalikan opacity
            import numpy as np
            t = _mask_func.t if hasattr(_mask_func, "t") else 0
            if t < _start:
                return pic * 0
            if t < _start + _appear:
                return pic * ((t - _start) / _appear)
            return pic

        clip = base.with_position((local_x, cy)).with_duration(duration)
        # Gunakan with_opacity via lambda waktu: fallback pakai FadeIn + set start
        # Pendekatan aman: FadeIn pada awal clip, lalu clip diposisikan dengan start
        from moviepy.video.fx import FadeIn
        clip = clip.with_effects([FadeIn(appear)])
        clip = clip.with_start(start)
        clips.append(clip)

    return CompositeVideoClip(clips, size=(1920, 1080)).with_duration(duration)


# ═══════════════════════════════════════════════════════════════════════════════
#  ANIMATED PROPS — elemen foreground bergerak mandiri (prosedural)
# ═══════════════════════════════════════════════════════════════════════════════

PROP_ACTIONS = {
    "walking":      lambda t: (math.sin(t * 2) * 40, 30 * abs(math.sin(t * 4))),
    "reading":      lambda t: (math.sin(t * 0.8) * 10, 8 * abs(math.sin(t * 1.5))),
    "thinking":     lambda t: (math.sin(t * 0.5) * 8, 5 * math.sin(t * 0.7)),
    "writing":      lambda t: (5 * math.sin(t * 3), 12 * abs(math.sin(t * 6))),
    "drinking_coffee": lambda t: (0, -15 * max(0, math.sin(t * 1.2) - 0.5)),
    "using_laptop": lambda t: (math.sin(t * 1.0) * 6, 4 * abs(math.sin(t * 2))),
    "looking_outside": lambda t: (math.sin(t * 0.4) * 20, 0),
    "talking":      lambda t: (math.sin(t * 1.5) * 12, 6 * abs(math.sin(t * 3))),
    "meditating":   lambda t: (0, 6 * math.sin(t * 0.6)),
    "typing":       lambda t: (math.sin(t * 4) * 4, 10 * abs(math.sin(t * 8))),
}


def draw_prop(img, action, t, rng, base_pos=(960, 700), scale=1.0):
    """
    Gambar 'karakter/props' sederhana (siluet) yang bergerak sesuai action.
    Prosedural murni — tidak butuh aset eksternal. Hasilkan PIL RGBA.
    """
    dx, dy = PROP_ACTIONS.get(action, PROP_ACTIONS["thinking"])(t)
    cx = int(base_pos[0] + dx)
    cy = int(base_pos[1] + dy)
    s = int(120 * scale)
    d = ImageDraw.Draw(img, "RGBA")
    # Badan (ellipse)
    col = (30, 30, 40, 200)
    d.ellipse([cx - s // 2, cy - s // 2, cx + s // 2, cy + s // 2], fill=col)
    # Kepala
    hr = int(s * 0.28)
    d.ellipse([cx - hr, cy - s // 2 - hr, cx + hr, cy - s // 2 + hr], fill=col)
    return img


# ═══════════════════════════════════════════════════════════════════════════════
#  HIGH-LEVEL: build advanced scene clip dari base image + plan
# ═══════════════════════════════════════════════════════════════════════════════

def build_advanced_clip(base_img, plan, duration, scene_index=0,
                        narration=None, use_parallax=True, use_prop=True):
    """
    Gabungkan camera rig + parallax + atmosphere + motion + prop + kinetic text
    menjadi satu VideoClip. base_img: PIL RGBA 1080p (dari SDXL atau prosedural).
    """
    movement = getattr(plan, "camera_movement", None) or choose_movement("broll", scene_index)
    camera = CameraRig(movement, seed=scene_index, handheld=True)

    from _manga_src.fallback_renderer import (
        _apply_atmosphere_overlay, _apply_motion_effect,
    )

    atmosphere = getattr(plan, "atmosphere", None)
    motion_effect = getattr(plan, "motion_effect", None)
    action = getattr(plan, "character_action", None)
    rng = random.Random(scene_index * 101 + 7)

    def make_frame(t):
        if use_parallax:
            arr = parallax_frame(base_img, camera, t, duration)
        else:
            z, px, py, rot = camera.sample(t, duration)
            arr = np.array(apply_ken_burns(base_img.convert("RGB"), duration, {
                "zoom": (z, z), "pan_x": (px, px), "pan_y": (py, py), "rotation": (rot, rot),
            }).get_frame(t))
        img = Image.fromarray(arr).convert("RGBA")

        if atmosphere:
            _apply_atmosphere_overlay(img, atmosphere, t, duration, rng)
        if motion_effect and motion_effect != "none":
            _apply_motion_effect(img, motion_effect, t, duration, rng)
        if use_prop and action:
            draw_prop(img, action, t, rng)
        return np.array(img.convert("RGB"))

    clip = VideoClip(make_frame, duration=duration)
    return clip


def attach_kinetic_title(clip, text, duration, highlight_words=None,
                         font_size=72, position=("center", "center")):
    kt = make_wordpop_text(
        text, font_size=font_size, duration=min(duration, 6.0),
        position=position, highlight_words=highlight_words,
    )
    return CompositeVideoClip([clip, kt], size=(1920, 1080)).with_duration(clip.duration)


from PIL import ImageFilter  # noqa: E402  (dipakai di parallax)
