from pathlib import Path
from moviepy import (
    CompositeVideoClip, AudioFileClip,
)
from renderers.base import (
    BaseRenderer, make_text_clip, attach_audio,
    W, H, FPS, PRESET, THREADS, GOLD,
)
from renderers.fallback_renderer import make_fallback_clip


class QuoteRenderer(BaseRenderer):
    def render(self, plan, audio_path, output_dir, duration, scene_index=0, narration=None):
        bg_clip = make_fallback_clip(duration, plan=plan, scene_index=scene_index)

        label_clip = make_text_clip(
            "KUTIPAN INSPIRATIF", 24, color=GOLD,
            position=("center", 120), animation="slide_up",
            duration=duration, bold=True,
        )

        quote_text = plan.text_content
        quote_clip = make_text_clip(
            f'"{quote_text}"', 36, color="white",
            position=("center", "center"), animation="fade_and_slide",
            duration=duration, max_width=W - 250,
            stroke_width=1, stroke_color="black",
        )

        final = CompositeVideoClip([
            bg_clip, label_clip, quote_clip,
        ], size=(W, H)).with_duration(duration)

        final, audio = attach_audio(final, audio_path)

        out = Path(output_dir) / f"quote_{scene_index:04d}.mp4"
        out.parent.mkdir(parents=True, exist_ok=True)
        final.write_videofile(
            str(out), fps=FPS, codec="libx264",
            audio_codec="aac", preset=PRESET, threads=THREADS, logger=None,
        )
        final.close()
        if audio:
            audio.close()
        return str(out)
