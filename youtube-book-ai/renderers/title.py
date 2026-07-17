from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from moviepy import (
    VideoClip, CompositeVideoClip, ImageClip,
)
from moviepy.video.fx import FadeIn
from renderers.base import (
    BaseRenderer, make_text_clip, attach_audio,
    W, H, FPS, PRESET, THREADS,
)


def _make_paper_bg(duration, fold_positions=None):
    rng = np.random.RandomState(0)
    base = np.array([235, 222, 205], dtype=np.uint8)
    noise = rng.randint(-8, 9, (H, W, 3), dtype=np.int16)
    textured = np.clip(base.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    X, Y = np.meshgrid(np.linspace(-1, 1, W), np.linspace(-1, 1, H))
    vignette = np.clip(1 - 0.08 * (X ** 2 + Y ** 2), 0, 1)[:, :, np.newaxis]
    textured = (textured.astype(float) * vignette).astype(np.uint8)

    if fold_positions:
        result = textured.copy().astype(float)
        for fy in fold_positions:
            for dy in range(-3, 4):
                yi = fy + dy
                if 0 <= yi < H:
                    factor = 1 - 0.045 * max(0, 1 - abs(dy) / 4)
                    result[yi] *= factor
        result = np.clip(result, 0, 255).astype(np.uint8)
    else:
        result = textured

    def make_frame(t):
        return result.copy()

    return VideoClip(make_frame, duration=duration)


def _render_book_illustration():
    W_ILL, H_ILL = 500, 620
    img = Image.new("RGBA", (W_ILL, H_ILL), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")

    warm = (248, 243, 236)
    gold = (210, 172, 75)
    sage = (118, 170, 133)
    dark_sage = (82, 142, 103)
    coral = (215, 130, 110)
    light_gold = (235, 220, 185, 60)

    draw.ellipse([180, 250, 380, 450], fill=light_gold)
    draw.ellipse([210, 110, 340, 240], fill=(gold[0], gold[1], gold[2], 18))

    draw.polygon([(40, 470), (250, 400), (250, 270), (40, 340)], fill=(35, 44, 58))
    draw.polygon([(460, 470), (250, 400), (250, 270), (460, 340)], fill=(35, 44, 58))
    draw.polygon([(45, 465), (250, 398), (250, 275), (45, 345)], fill=warm)
    draw.polygon([(455, 465), (250, 398), (250, 275), (455, 345)], fill=warm)

    for i in range(3):
        y_off = 8 + i * 10
        draw.line([(55, 350 + y_off), (240, 284 + y_off)], fill=(215, 208, 198), width=2)
        draw.line([(445, 350 + y_off), (260, 284 + y_off)], fill=(215, 208, 198), width=2)

    draw.line([(250, 400), (250, 270)], fill=(200, 190, 178), width=3)

    draw.polygon([(248, 280), (258, 280), (253, 320), (250, 315), (247, 320)], fill=gold)

    draw.line([(252, 290), (255, 215), (265, 155), (290, 100)], fill=sage, width=7, joint="curve")
    draw.ellipse([240, 230, 275, 260], fill=dark_sage)
    draw.ellipse([245, 235, 270, 255], fill=sage)
    draw.ellipse([270, 165, 310, 195], fill=dark_sage)
    draw.ellipse([275, 170, 305, 190], fill=sage)
    draw.ellipse([275, 110, 315, 145], fill=sage)
    draw.ellipse([280, 120, 310, 140], fill=dark_sage)
    draw.ellipse([290, 88, 315, 113], fill=coral)
    draw.ellipse([295, 93, 310, 108], fill=(235, 150, 130))

    sparkles = [(340, 68, 8), (180, 310, 6), (400, 210, 5), (130, 190, 4), (330, 340, 5)]
    for sx, sy, sr in sparkles:
        draw.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=gold)
        draw.ellipse([sx - sr // 2, sy - sr // 2, sx + sr // 2, sy + sr // 2], fill=(245, 230, 180))

    return img


def _create_ornaments():
    img = Image.new("RGBA", (300, 40), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")
    dots = [
        (70, 20, 6, (220, 150, 50, 200)),
        (100, 20, 5, (230, 165, 55, 180)),
        (130, 20, 7, (210, 140, 45, 220)),
        (160, 20, 5, (230, 165, 55, 180)),
        (190, 20, 6, (220, 150, 50, 200)),
    ]
    for x, y, r, c in dots:
        draw.ellipse([x - r, y - r, x + r, y + r], fill=c)
    return img


def _split_chapter_text(text):
    if ":" not in text:
        return text, ""
    parts = text.split(":", 1)
    prefix = parts[0].strip()
    subtitle = parts[1].strip()
    words = subtitle.split()
    if not words:
        return prefix + ":", ""
    top_line = f"{prefix}: {words[0]}"
    bottom_line = " ".join(words[1:])
    return top_line, bottom_line


class TitleRenderer(BaseRenderer):
    def render(self, plan, audio_path, output_dir, duration, scene_index=0, narration=None):
        bg_clip = _make_paper_bg(duration)

        text = plan.text_content
        is_chapter = text.startswith("Bab") or text.startswith("BAB")

        if is_chapter:
            top_text, bottom_text = _split_chapter_text(text)

            FOLD_Y1 = 470
            FOLD_Y2 = 590
            bg_clip = _make_paper_bg(duration, fold_positions=[FOLD_Y1, FOLD_Y2])

            top_clip = make_text_clip(
                top_text, 48, color=(42, 42, 50),
                position=("center", 400), animation="fade_and_slide",
                duration=duration, bold=True, max_width=1600,
            )

            ornament_pil = _create_ornaments()
            ornament_arr = np.array(ornament_pil.convert("RGBA"))
            ornament_rgb = ImageClip(ornament_arr[:, :, :3]).with_duration(duration)
            ornament_mask = ImageClip(ornament_arr[:, :, 3], is_mask=True).with_duration(duration)
            ornament_clip = ornament_rgb.with_mask(ornament_mask).with_position(("center", 470)).with_effects([FadeIn(0.6)])

            layers = [bg_clip, top_clip, ornament_clip]

            if bottom_text:
                bottom_clip = make_text_clip(
                    bottom_text, 40, color=(42, 42, 50),
                    position=("center", 540), animation="fade_and_slide",
                    duration=duration, bold=False, max_width=1600,
                )
                layers.append(bottom_clip)
        else:
            lines = text.split("\n")
            book_title = lines[0] if lines else "Judul Buku"
            book_author = lines[1].replace("oleh ", "") if len(lines) > 1 else ""

            title_len = len(book_title)
            if title_len <= 15:
                title_size = 96
            elif title_len <= 25:
                title_size = 82
            elif title_len <= 40:
                title_size = 70
            else:
                title_size = 58

            ill_pil = _render_book_illustration()
            ill_arr = np.array(ill_pil.convert("RGBA"))
            ill_rgb = ImageClip(ill_arr[:, :, :3]).with_duration(duration)
            ill_mask = ImageClip(ill_arr[:, :, 3], is_mask=True).with_duration(duration)
            ill_clip = ill_rgb.with_mask(ill_mask).with_position((1180, 240)).with_effects([FadeIn(0.8)])

            badge_clip = make_text_clip(
                "RINGKASAN BUKU", 16, color=(160, 160, 170),
                position=(100, 55), animation="fade_in",
                duration=duration,
            )

            shadow_clip = make_text_clip(
                book_title, title_size, color=(205, 198, 188),
                position=(104, 365), animation="fade_and_slide",
                duration=duration, bold=True, max_width=900,
                text_align="left", horizontal_align="left",
            )

            title_clip = make_text_clip(
                book_title, title_size, color=(42, 52, 70),
                position=(100, 361), animation="fade_and_slide",
                duration=duration, bold=True, max_width=900,
                text_align="left", horizontal_align="left",
            )

            author_y = 361 + max(title_size * 1.4, 80)
            author_clip = make_text_clip(
                f"oleh {book_author}" if book_author else "",
                22, color=(150, 150, 165),
                position=(100, author_y), animation="slide_up",
                duration=duration, text_align="left", horizontal_align="left",
            )

            layers = [bg_clip, ill_clip, shadow_clip, title_clip, author_clip, badge_clip]

        final = CompositeVideoClip(layers, size=(W, H)).with_duration(duration)
        final, audio = attach_audio(final, audio_path)

        out = Path(output_dir) / f"title_{scene_index:04d}.mp4"
        out.parent.mkdir(parents=True, exist_ok=True)
        final.write_videofile(
            str(out), fps=FPS, codec="libx264",
            audio_codec="aac", preset=PRESET, threads=THREADS, logger=None,
        )
        final.close()
        if audio:
            audio.close()
        return str(out)
