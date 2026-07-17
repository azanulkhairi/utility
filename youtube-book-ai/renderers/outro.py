from pathlib import Path
from moviepy import (
    CompositeVideoClip, AudioFileClip,
)
from renderers.base import (
    BaseRenderer, make_text_clip, attach_audio,
    W, H, FPS, PRESET, THREADS, GOLD,
)
from renderers.fallback_renderer import make_fallback_clip


class OutroRenderer(BaseRenderer):
    def render(self, plan, audio_path, output_dir, duration, scene_index=0, narration=None):
        bg_clip = make_fallback_clip(duration, plan=plan, scene_index=scene_index)
        layers = [bg_clip]

        lines = plan.text_content.split("\n")
        closing_text = lines[0] if lines else ""
        cta_text = lines[1] if len(lines) > 1 else lines[0] if len(lines) == 1 else ""

        if closing_text:
            closing_clip = make_text_clip(
                closing_text, 28, color="white",
                position=("center", 160), animation="fade_in",
                duration=duration, max_width=W - 250,
            )
            layers.append(closing_clip)

        if cta_text:
            cta_clip = make_text_clip(
                cta_text, 26, color=GOLD,
                position=("center", "center"), animation="fade_and_slide",
                duration=duration, max_width=W - 250, bold=True,
            )
            layers.append(cta_clip)

        cta_bottom = H - 120
        subscribe_clip = make_text_clip(
            "SUBSCRIBE  \u2022  LIKE  \u2022  SHARE", 30, color="white",
            position=("center", cta_bottom), animation="fade_in",
            duration=duration, bold=True,
        )
        layers.append(subscribe_clip)

        final = CompositeVideoClip(layers, size=(W, H)).with_duration(duration)
        final, audio = attach_audio(final, audio_path)

        out = Path(output_dir) / f"outro_{scene_index:04d}.mp4"
        out.parent.mkdir(parents=True, exist_ok=True)
        final.write_videofile(
            str(out), fps=FPS, codec="libx264",
            audio_codec="aac", preset=PRESET, threads=THREADS, logger=None,
        )
        final.close()
        if audio:
            audio.close()
        return str(out)
