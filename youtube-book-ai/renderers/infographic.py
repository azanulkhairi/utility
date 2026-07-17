import math
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from moviepy import (
    VideoClip, CompositeVideoClip, AudioFileClip,
)
from renderers.base import (
    BaseRenderer, attach_audio, _font_path, W, H, FPS, PRESET, THREADS,
)


BG = (15, 23, 42)
ACCENT = (59, 130, 246)
TEXT_COLOR = (203, 213, 225)
GRID_COLOR = (30, 41, 59)


class InfographicRenderer(BaseRenderer):
    def render(self, plan, audio_path, output_dir, duration, scene_index=0, narration=None):
        bg_clip = self._make_infographic(duration, plan)

        layers = [bg_clip]

        final = CompositeVideoClip(layers, size=(W, H)).with_duration(duration)
        final, audio = attach_audio(final, audio_path)

        out = Path(output_dir) / f"infographic_{scene_index:04d}.mp4"
        out.parent.mkdir(parents=True, exist_ok=True)
        final.write_videofile(
            str(out), fps=FPS, codec="libx264",
            audio_codec="aac", preset=PRESET, threads=THREADS, logger=None,
        )
        final.close()
        if audio:
            audio.close()
        return str(out)

    def _make_infographic(self, duration, plan):
        def make_frame(t):
            progress = min(max(t / duration if duration > 0 else 0, 0), 1)

            img = Image.new("RGBA", (W, H), BG + (255,))
            draw = ImageDraw.Draw(img, "RGBA")

            for y in range(0, H, 8):
                alpha = int(2 + math.sin(t * 0.2 + y * 0.005) * 1)
                draw.line([(0, y), (W, y)], fill=GRID_COLOR + (alpha,))

            bar_count = 4
            bar_w = 160
            gap = 60
            total_w = bar_count * bar_w + (bar_count - 1) * gap
            start_x = (W - total_w) // 2
            bar_h = 300
            bar_y = H // 2 - bar_h // 2 + 40

            bar_values = [35, 58, 72, 90]
            labels = [f"Langkah {i+1}" for i in range(bar_count)]

            try:
                font_title = ImageFont.truetype(_font_path() or "arial.ttf", 28)
            except Exception:
                font_title = ImageFont.load_default()
            title = "PROGRES"
            bbox = draw.textbbox((0, 0), title, font=font_title)
            draw.text(((W - (bbox[2] - bbox[0])) // 2, 60),
                      title, fill=TEXT_COLOR + (230,), font=font_title)

            try:
                font_pct = ImageFont.truetype(_font_path() or "arial.ttf", 22)
            except Exception:
                font_pct = ImageFont.load_default()
            try:
                font_lbl = ImageFont.truetype(_font_path() or "arial.ttf", 16)
            except Exception:
                font_lbl = ImageFont.load_default()

            for i in range(bar_count):
                bx = start_x + i * (bar_w + gap)
                fill_pct = bar_values[i] / 100 * min(1, progress * 1.5)
                bh = int(bar_h * fill_pct)
                by = bar_y + bar_h - bh

                draw.rounded_rectangle(
                    [(bx, by), (bx + bar_w, bar_y + bar_h)],
                    radius=4, fill=ACCENT + (200,),
                )
                draw.rounded_rectangle(
                    [(bx, by), (bx + bar_w, bar_y + bar_h)],
                    radius=4, outline=TEXT_COLOR + (50,), width=1,
                )

                pct = f"{bar_values[i]}%"
                bbox = draw.textbbox((0, 0), pct, font=font_pct)
                pw = bbox[2] - bbox[0]
                draw.text((bx + (bar_w - pw) // 2, by - 30),
                          pct, fill=ACCENT + (230,), font=font_pct)

                bbox = draw.textbbox((0, 0), labels[i], font=font_lbl)
                lw = bbox[2] - bbox[0]
                draw.text((bx + (bar_w - lw) // 2, bar_y + bar_h + 10),
                          labels[i], fill=TEXT_COLOR + (180,), font=font_lbl)

            return np.array(img.convert("RGB"))

        return VideoClip(make_frame, duration=duration)
