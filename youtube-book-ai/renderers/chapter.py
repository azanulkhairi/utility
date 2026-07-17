from pathlib import Path
import re
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from moviepy import VideoClip, AudioFileClip
from renderers.base import (
    BaseRenderer, attach_audio, W, H, FPS, PRESET, THREADS, _font_bold_path, _font_path,
)


# ─── Constants ───────────────────────────────────────────────────────────────
MARGIN = 80
TITLE_MAX_WIDTH = W - MARGIN * 2
BADGE_Y = 55
TITLE_START_Y = 120
TITLE_LINE_GAP = 6
ACCENT_GAP = 20
ACCENT_WIDTH = 80
ACCENT_HEIGHT = 3
OVERLAY_HEIGHT = int(H * 0.35)

MOOD_PALETTES = {
    "inspirational": {"primary": (249, 115, 22), "secondary": (251, 191, 36)},
    "motivation": {"primary": (245, 158, 11), "secondary": (251, 191, 36)},
    "business": {"primary": (59, 130, 246), "secondary": (147, 197, 253)},
    "psychology": {"primary": (139, 92, 246), "secondary": (196, 181, 253)},
    "nature": {"primary": (16, 185, 129), "secondary": (110, 231, 183)},
    "finance": {"primary": (5, 150, 105), "secondary": (52, 211, 153)},
}

MOOD_KEYWORDS = {
    "inspirational": ["ikigai", "purpose", "meaning", "calling", "passion", "art of", "staying", "find", "why"],
    "motivation": ["success", "win", "achieve", "motivation", "drive", "power", "strong", "force", "sukses"],
    "business": ["leadership", "business", "management", "entrepreneur", "strategy", "organization", "lead", "manager"],
    "psychology": ["habit", "mindset", "psychology", "think", "brain", "mind", "mental", "behavior", "berpikir"],
    "nature": ["nature", "growth", "environment", "natural", "life", "living", "tumbuh", "alam", "berkembang"],
    "finance": ["money", "rich", "wealth", "finance", "invest", "economy", "financial", "kaya", "uang"],
}

_FONT_BOLD = None
_FONT_REG = None


def _get_font_bold(size):
    global _FONT_BOLD
    fp = _font_bold_path()
    if fp:
        try:
            return ImageFont.truetype(fp, size)
        except Exception:
            pass
    return ImageFont.load_default()


def _text_width(text, font):
    bbox = font.getbbox(text)
    return bbox[2] - bbox[0] if bbox else len(text) * font.size * 0.6


def _fit_text_lines(text, max_width, start_size=56, max_lines=3):
    words = text.split()
    if not words:
        return [""], 14
    for size in range(start_size, 10, -2):
        font = _get_font_bold(size)
        lines, cur = [], []
        for w in words:
            cand = " ".join(cur + [w]) if cur else w
            if _text_width(cand, font) <= max_width:
                cur.append(w)
            else:
                if cur:
                    lines.append(" ".join(cur))
                cur = [w]
            if len(lines) >= max_lines:
                break
        if cur and len(lines) < max_lines:
            lines.append(" ".join(cur))
        if lines:
            return lines, size
    return [text], 14


def _detect_mood(title):
    lower = title.lower()
    scores = {}
    for mood, keywords in MOOD_KEYWORDS.items():
        score = sum(1 for kw in keywords if kw in lower)
        if score > 0:
            scores[mood] = score
    return max(scores, key=scores.get) if scores else "neutral"


def _get_palette(mood):
    return MOOD_PALETTES.get(mood, {"primary": (100, 110, 140), "secondary": (180, 190, 210)})


def _parse_chapter_text(text):
    num, title = "", text
    if ":" in text:
        parts = text.split(":", 1)
        title = parts[1].strip()
        nums = [w for w in parts[0].split() if w.isdigit()]
        num = nums[0] if nums else ""
    return num, title


def _cinematic_grade(scene_pil, palette):
    arr = np.array(scene_pil.convert("RGB")).astype(np.float32)
    arr = (arr - 128) * 1.05 + 128
    pr, pg, pb = palette["primary"]
    arr[..., 0] *= (0.97 + (pr / 255.0) * 0.06)
    arr[..., 1] *= (0.97 + (pg / 255.0) * 0.05)
    arr[..., 2] *= (0.97 + (pb / 255.0) * 0.04)
    for y in range(H):
        dx = (np.arange(W) - W / 2) / (W / 2)
        dy = (y - H * 0.15) / (H * 0.5)
        d = np.sqrt(dx * dx + np.maximum(0, dy * dy)) * 0.12
        arr[y] *= np.clip(1.0 - d, 0.85, 1.0)[:, np.newaxis]
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).convert("RGB")


def _compute_layout(chapter_title, chapter_num):
    title_lines, font_size = _fit_text_lines(chapter_title, TITLE_MAX_WIDTH, 56)
    line_h = int(font_size * 1.3)
    total_h = len(title_lines) * line_h + (len(title_lines) - 1) * TITLE_LINE_GAP
    avail = OVERLAY_HEIGHT - TITLE_START_Y - ACCENT_GAP - ACCENT_HEIGHT
    block_y = TITLE_START_Y + max(0, (avail - total_h) // 2)
    return {
        "lines": title_lines,
        "font_size": font_size,
        "line_h": line_h,
        "block_y": block_y,
        "total_h": total_h,
        "accent_y": block_y + total_h + ACCENT_GAP,
    }


def _render_overlay(scene_pil, layout, chapter_num, palette, anim_t):
    """Composite scene + gradient + text into final 1920x1080 RGB frame."""
    img = scene_pil.convert("RGBA")
    draw = ImageDraw.Draw(img, "RGBA")

    # ── Top gradient ──
    for y in range(OVERLAY_HEIGHT):
        ratio = y / OVERLAY_HEIGHT
        alpha = int(200 * max(0, 1 - ratio ** 1.8))
        draw.line([(0, y), (W, y)], fill=(0, 0, 0, alpha))

    # ── Bottom glow ──
    for y in range(H - 80, H):
        ratio = (y - (H - 80)) / 80
        alpha = int(18 * ratio)
        draw.line([(0, y), (W, y)], fill=(220, 207, 181, alpha))

    # Animation progress
    fade = min(anim_t / 0.5, 1.0)
    line_fade = max(0, min((anim_t - 0.15) / 0.5, 1.0))
    accent_fade = max(0, min((anim_t - 0.3) / 0.4, 1.0))

    # ── Badge ──
    if chapter_num:
        bt = f"Chapter {chapter_num}"
        bf = _get_font_bold(24)
        bb = bf.getbbox(bt)
        bx = (W - (bb[2] - bb[0])) // 2
        draw.text((bx, BADGE_Y), bt, fill=(*palette["secondary"], int(fade * 230)), font=bf)

    # ── Title lines ──
    tf = _get_font_bold(layout["font_size"])
    for i, line in enumerate(layout["lines"]):
        bb = tf.getbbox(line)
        tx = (W - (bb[2] - bb[0])) // 2
        ty = layout["block_y"] + i * (layout["line_h"] + TITLE_LINE_GAP)
        draw.text((tx, ty), line, fill=(255, 255, 255, int(line_fade * 255)), font=tf)

    # ── Accent bar ──
    cw = max(2, int(ACCENT_WIDTH * accent_fade))
    cx = (W - cw) // 2
    c = palette["secondary"]
    draw.rectangle([(cx, layout["accent_y"]), (cx + cw, layout["accent_y"] + ACCENT_HEIGHT)],
                   fill=(*c, int(220 * accent_fade)))

    return img.convert("RGB")


class ChapterRenderer(BaseRenderer):
    def render(self, plan, audio_path, output_dir, duration, scene_index=0, narration=None):
        text = plan.text_content or "Bab: Chapter"
        chapter_num, chapter_title = _parse_chapter_text(text)
        mood = _detect_mood(chapter_title)
        palette = _get_palette(mood)

        # Pre-render scene once (static)
        from scene_illustrator import draw_scene
        scene_pil = _cinematic_grade(draw_scene(chapter_title, 0, alpha=255), palette)
        scene_arr = np.array(scene_pil)

        # Pre-compute text layout
        layout = _compute_layout(chapter_title, chapter_num)

        # Per-frame generation: Ken Burns + overlay
        zoom_start, zoom_end = 1.0, 1.06
        pan_x_start, pan_y_start = 0, 0
        pan_x_end, pan_y_end = 0, -20

        def make_frame(t):
            progress = min(t / duration, 1.0) if duration > 0 else 0
            zoom = zoom_start + (zoom_end - zoom_start) * progress
            pan_x = pan_x_start + (pan_x_end - pan_x_start) * progress
            pan_y = pan_y_start + (pan_y_end - pan_y_start) * progress

            cw = int(W / zoom)
            ch = int(H / zoom)
            x = max(0, min(W - cw, int(W // 2 + pan_x - cw // 2)))
            y = max(0, min(H - ch, int(H // 2 + pan_y - ch // 2)))

            cropped = Image.fromarray(scene_arr[y:y+ch, x:x+cw]).resize((W, H), Image.LANCZOS)
            return np.array(_render_overlay(cropped, layout, chapter_num, palette, t))

        final = VideoClip(make_frame, duration=duration)
        final, audio = attach_audio(final, audio_path)

        out = Path(output_dir) / f"chapter_{scene_index:04d}.mp4"
        out.parent.mkdir(parents=True, exist_ok=True)
        final.write_videofile(
            str(out), fps=FPS, codec="libx264",
            audio_codec="aac", preset=PRESET, threads=THREADS, logger=None,
        )
        final.close()
        if audio:
            audio.close()

        return str(out)
