import numpy as np
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
from moviepy import VideoClip, CompositeVideoClip, ImageClip
from moviepy.video.fx import FadeIn, FadeOut

from renderers.base import _font_bold_path, W, H

SUBTITLE_BG = (0, 0, 0)
SUBTITLE_OPACITY = 0.45
SUBTITLE_PADDING = 32
SUBTITLE_RADIUS = 24
SUBTITLE_MAX_WIDTH_RATIO = 0.75
SUBTITLE_Y_RATIO = 0.80
SUBTITLE_MAX_LINES = 2
SUBTITLE_CTA_SAFE = 120
FADE_DURATION = 0.3

_FONT_CACHE_SIZE = {}


def _get_font(size):
    fp = _font_bold_path()
    if fp:
        try:
            return ImageFont.truetype(fp, size)
        except Exception:
            pass
    return ImageFont.load_default()


def _measure_text(text, font):
    bbox = font.getbbox(text)
    return bbox[2] - bbox[0] if bbox else 0


def _fit_font_size(text, max_width, start_size=40, min_size=18):
    words = text.split()
    if not words:
        return min_size, [""]
    for size in range(start_size, min_size - 1, -2):
        font = _get_font(size)
        lines, cur = [], []
        ok = True
        for w in words:
            cand = " ".join(cur + [w]) if cur else w
            # jika 1 kata sendiri sudah lebih panjang dari max_width, pecah kata
            if _measure_text(cand, font) <= max_width:
                cur.append(w)
            else:
                if cur:
                    lines.append(" ".join(cur))
                else:
                    # pecah kata panjang jadi potongan
                    piece = ""
                    for ch in w:
                        if _measure_text(piece + ch, font) <= max_width or not piece:
                            piece += ch
                        else:
                            lines.append(piece)
                            piece = ch
                    if piece:
                        lines.append(piece)
                    cur = []
                if len(lines) >= SUBTITLE_MAX_LINES:
                    ok = False
                    break
        if cur and ok and len(lines) < SUBTITLE_MAX_LINES:
            lines.append(" ".join(cur))
        if lines and ok:
            # validasi tiap line <= max_width
            if all(_measure_text(ln, font) <= max_width for ln in lines):
                return size, lines
    # fallback: ukuran min, wrap kasar per kata
    font = _get_font(min_size)
    lines, cur = [], []
    for w in words:
        cand = " ".join(cur + [w]) if cur else w
        if _measure_text(cand, font) <= max_width:
            cur.append(w)
        else:
            if cur:
                lines.append(" ".join(cur))
            else:
                piece = ""
                for ch in w:
                    if _measure_text(piece + ch, font) <= max_width or not piece:
                        piece += ch
                    else:
                        lines.append(piece)
                        piece = ch
                if piece:
                    lines.append(piece)
            cur = [w]
    if cur:
        lines.append(" ".join(cur))
    return min_size, lines[-SUBTITLE_MAX_LINES:]


def render_subtitle(text, duration, width=W, height=H):
    text = text.strip()
    if not text or duration <= 0:
        return None

    max_width = int(width * SUBTITLE_MAX_WIDTH_RATIO)
    y_pos = int(height * SUBTITLE_Y_RATIO)

    font_size, lines = _fit_font_size(text, max_width)
    font = _get_font(font_size)
    line_h = int(font_size * 1.35)

    line_imgs = []
    for line in lines:
        tw = _measure_text(line, font)
        th = line_h
        img = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img, "RGBA")
        draw.text((0, 0), line, fill=(255, 255, 255, 255), font=font)
        line_imgs.append(img)

    # box menyesuaikan lebar teks aktual (center div) bukan max_width
    box_text_w = max(im.width for im in line_imgs) if line_imgs else 0
    total_th = sum(im.height for im in line_imgs)
    text_img = Image.new("RGBA", (box_text_w, total_th), (0, 0, 0, 0))
    y_offset = 0
    for im in line_imgs:
        x_offset = (box_text_w - im.width) // 2
        text_img.paste(im, (x_offset, y_offset), im)
        y_offset += im.height

    box_w = box_text_w + SUBTITLE_PADDING * 2
    box_h = total_th + SUBTITLE_PADDING * 2
    bg_img = Image.new("RGBA", (box_w, box_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(bg_img, "RGBA")
    alpha = int(255 * SUBTITLE_OPACITY)
    draw.rounded_rectangle(
        [(0, 0), (box_w - 1, box_h - 1)],
        radius=SUBTITLE_RADIUS,
        fill=(*SUBTITLE_BG, alpha),
    )
    bg_img.paste(text_img, (SUBTITLE_PADDING, SUBTITLE_PADDING), text_img)

    rgb = bg_img.convert("RGB")
    alpha_ch = bg_img.split()[3]
    full_frame = Image.new("RGB", (width, height), (0, 0, 0))
    # pusat horizontal & vertikal di area bawah tengah, aman dari CTA
    fx = (width - box_w) // 2
    fy = y_pos - box_h // 2
    fy = min(fy, height - box_h - SUBTITLE_CTA_SAFE)
    fy = max(fy, SUBTITLE_PADDING)

    def make_frame(t):
        frame = full_frame.copy()
        frame.paste(rgb, (fx, fy))
        return np.array(frame)

    clip = VideoClip(make_frame, duration=duration)

    mask_full = Image.new("L", (width, height), 0)
    mask_full.paste(alpha_ch, (fx, fy))
    mask_clip = ImageClip(np.array(mask_full), is_mask=True).with_duration(duration)
    clip = clip.with_mask(mask_clip)
    clip = clip.with_effects([FadeIn(FADE_DURATION), FadeOut(FADE_DURATION)])

    return clip
