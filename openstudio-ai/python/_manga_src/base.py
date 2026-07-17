from pathlib import Path
from moviepy import (
    VideoClip, ColorClip, TextClip, CompositeVideoClip,
    AudioFileClip, VideoFileClip,
)
from moviepy.video.fx import FadeIn, FadeOut, SlideIn, SlideOut
from _manga_src.camera import apply_ken_burns, choose_movement


W = 1920
H = 1080
FPS = 30
GOLD = (245, 158, 11)
PRESET = "ultrafast"
THREADS = 4

_FONT_CACHE = None
_FONT_BOLD_CACHE = None


def _font_path():
    global _FONT_CACHE
    if _FONT_CACHE:
        return _FONT_CACHE
    candidates = [
        "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/calibri.ttf",
        "C:/Windows/Fonts/consola.ttf",
        "C:/Windows/Fonts/impact.ttf",
        "C:/Windows/Fonts/ARIALBD.TTF",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ]
    for p in candidates:
        if Path(p).exists():
            _FONT_CACHE = p
            return p
    _FONT_CACHE = None
    return None


def _font_bold_path():
    global _FONT_BOLD_CACHE
    if _FONT_BOLD_CACHE:
        return _FONT_BOLD_CACHE
    candidates = [
        "C:/Windows/Fonts/ARIALBD.TTF",
        "C:/Windows/Fonts/seguisb.ttf",
        "C:/Windows/Fonts/calibrib.ttf",
        "C:/Windows/Fonts/arial.ttf",
    ]
    for p in candidates:
        if Path(p).exists():
            _FONT_BOLD_CACHE = p
            return p
    _FONT_BOLD_CACHE = _font_path()
    return _FONT_BOLD_CACHE


def make_text_clip(text, font_size, color="white", position="center",
                   animation="fade_in", duration=3, max_width=W - 200,
                   stroke_width=0, stroke_color="black", bold=False,
                   text_align="center", horizontal_align="center"):
    kwargs = {
        "text": text,
        "font": _font_bold_path() if bold else _font_path(),
        "font_size": font_size,
        "color": color,
        "stroke_color": stroke_color if stroke_width > 0 else None,
        "stroke_width": stroke_width,
        "size": (max_width, None),
        "method": "label",
        "text_align": text_align,
        "horizontal_align": horizontal_align,
        "vertical_align": "center",
        "duration": duration,
    }
    if kwargs["stroke_color"] is None:
        del kwargs["stroke_color"]
        del kwargs["stroke_width"]

    txt = TextClip(**kwargs)
    txt = txt.with_duration(duration).with_position(position)

    if animation == "fade_in":
        txt = txt.with_effects([FadeIn(0.5)])
    elif animation == "slide_up":
        txt = txt.with_effects([SlideIn(0.6, "bottom")])
    elif animation == "fade_and_slide":
        txt = txt.with_effects([FadeIn(0.4), SlideIn(0.5, "bottom")])
    return txt


def make_bg_gradient(duration, palette, speed=0.3):
    from PIL import Image, ImageDraw
    import math

    def make_frame(t):
        img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img, "RGBA")
        phase = t * speed
        for y in range(H):
            ratio = y / H
            ci = int((phase + ratio * 3) % len(palette))
            c1 = palette[ci % len(palette)]
            c2 = palette[(ci + 1) % len(palette)]
            blend = (phase + ratio * 3) % 1
            r = int(c1[0] + (c2[0] - c1[0]) * blend)
            g = int(c1[1] + (c2[1] - c1[1]) * blend)
            b = int(c1[2] + (c2[2] - c1[2]) * blend)
            draw.line([(0, y), (W, y)], fill=(r, g, b))
        return __import__("numpy").array(img.convert("RGB"))

    return VideoClip(make_frame, duration=duration)


def attach_audio(clip, audio_path):
    if audio_path and Path(audio_path).exists():
        audio = AudioFileClip(str(audio_path))
        clip = clip.with_audio(audio)
        return clip, audio
    return clip, None


def render_static_with_camera(pil_image, duration, movement=None, scene_type="illustration", scene_index=0):
    if movement is None:
        movement = choose_movement(scene_type, scene_index)
    return apply_ken_burns(pil_image, duration, movement)


class BaseRenderer:
    def render(self, plan, audio_path, output_dir, duration, scene_index=0, narration=None):
        raise NotImplementedError
