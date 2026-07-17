from pathlib import Path
from moviepy import (
    CompositeVideoClip, AudioFileClip,
)
from renderers.base import (
    BaseRenderer, attach_audio, W, H, FPS, PRESET, THREADS,
)
from renderers.fallback_renderer import make_fallback_clip


_USE_SDXL = False

def use_sdxl(enabled=True):
    global _USE_SDXL
    _USE_SDXL = enabled


class IllustrationRenderer(BaseRenderer):
    def render(self, plan, audio_path, output_dir, duration, scene_index=0, narration=None):
        bg_clip = make_fallback_clip(duration, plan=plan, scene_index=scene_index, use_sdxl=_USE_SDXL)

        layers = [bg_clip]

        final = CompositeVideoClip(layers, size=(W, H)).with_duration(duration)
        final, audio = attach_audio(final, audio_path)

        out = Path(output_dir) / f"illustration_{scene_index:04d}.mp4"
        out.parent.mkdir(parents=True, exist_ok=True)
        final.write_videofile(
            str(out), fps=FPS, codec="libx264",
            audio_codec="aac", preset=PRESET, threads=THREADS, logger=None,
        )
        final.close()
        if audio:
            audio.close()
        return str(out)
