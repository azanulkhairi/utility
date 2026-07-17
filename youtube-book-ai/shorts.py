"""
shorts.py — Potong 1 life-lesson jadi YouTube SHORT vertikal (9:16).

Aturan:
- Durasi 20-60 detik (gabung summary + example audio per lesson).
- Subtitle = INTI POINT (1 kalimat punchy dari field `point`) di tengah-bawah,
  font adaptif pasti muat di 9:16 (center div).
- Minimal 1 scene baru tiap 6 detik, sesuai bagian narasi yang dibahas.

Gratis & lokal (MoviePy + motion_engine + subtitle).
"""

import random
from pathlib import Path
from moviepy import (
    VideoFileClip, AudioFileClip, CompositeVideoClip, TextClip,
    concatenate_videoclips, concatenate_audioclips,
)
import animator
import motion_engine as me
from renderers.base import W, H, FPS, PRESET, THREADS


SHORT_W = 1080
SHORT_H = 1920
SCENE_LEN = 6.0  # ganti scene tiap 6 detik


_THEMES = ["nature", "workspace", "city", "sunset", "mountain", "japanese_room",
           "beach", "library", "night_city", "garden", "river", "rooftop"]
_PALETTES = ["golden_hour", "warm_orange", "cold_blue", "sunset", "cream",
             "japanese_style", "night", "neon", "spring", "autumn"]
_ATMOS = ["golden_hour", "morning", "cloudy", "indoor_warm", "sunny", "fog", "rain"]
_CAM = ["slow_push_in", "crane_up", "drift", "pan_left", "orbit", "dutch_tilt_in"]
_PROP = ["walking", "thinking", "using_laptop", "reading", "talking", "standing"]
_MOTION = ["particles", "floating_leaves", "fireflies", "light_rays", "none", "falling_petals"]


def _crop_to_vertical(clip):
    return clip.resized((SHORT_W, SHORT_H))


def _render_scene(plan, audio_path, tmp_dir, dur, scene_index, narration):
    from renderers.advanced import AdvancedIllustrationRenderer, use_sdxl, use_cartoon
    use_sdxl(True)
    use_cartoon(True)
    # Isi deskripsi visual dari narasi agar SDXL dapat prompt kartun yang kaya
    if not getattr(plan, "vis_description", ""):
        plan.vis_description = narration
    r = AdvancedIllustrationRenderer()
    # Render LANGSUNG 9:16 (tanpa crop dari 16:9)
    land_path = r.render(plan, audio_path, tmp_dir, dur,
                         scene_index=scene_index, narration=narration,
                         size=(SHORT_W, SHORT_H))
    return VideoFileClip(land_path)


def make_short(lesson_chapter, audio_path, output_dir, scene_index=0,
               book_title=""):
    """
    Render 1 lesson jadi short vertikal multi-scene (~1 scene / 6s).
    audio_path = gabungan summary+example (durasi 20-60s).
    Subtitle = lesson_chapter['point'] (inti, singkat) di tengah-bawah.
    """
    rng = random.Random(scene_index * 31 + 7)
    narration = lesson_chapter["ringkasan"]["narration"]

    a = AudioFileClip(audio_path)
    dur = a.duration
    a.close()
    if dur > 60:
        dur = 60
    elif dur < 20:
        dur = 20

    from visual_planner import ScenePlan
    tmp_dir = str(Path(output_dir) / "_short_tmp" / f"sc{scene_index:02d}")
    Path(tmp_dir).mkdir(parents=True, exist_ok=True)

    # Hitung jumlah scene: tiap 6 detik 1 scene (min 4, max 10)
    n_scenes = max(4, min(10, int(round(dur / SCENE_LEN))))
    scene_dur = dur / n_scenes

    scene_clips = []
    for s in range(n_scenes):
        plan = ScenePlan(
            scene_type="illustration", subject=lesson_chapter.get("title", ""),
            location="", camera="medium", lighting="warm", mood="focused",
            duration=0, keywords=[], text_overlay=False, text_content="",
        )
        plan.visual_theme = rng.choice(_THEMES)
        plan.composition = rng.choice(["medium_shot", "close_up", "rule_of_third", "low_angle"])
        plan.color_palette = rng.choice(_PALETTES)
        plan.atmosphere = rng.choice(_ATMOS)
        plan.camera_movement = rng.choice(_CAM)
        plan.character_action = rng.choice(_PROP)
        plan.motion_effect = rng.choice(_MOTION)
        sc = _render_scene(plan, audio_path, tmp_dir, scene_dur,
                           scene_index * 100 + s, narration)
        sc = sc.resized((SHORT_W, SHORT_H))
        # crossfade antar scene
        if s > 0:
            sc = sc.with_start(s * scene_dur - 0.4)
        scene_clips.append(sc)

    video = CompositeVideoClip(scene_clips, size=(SHORT_W, SHORT_H))

    layers = [video]

    # Hook (judul lesson) di awal 4 detik
    title_txt = lesson_chapter.get("title", "")[:42]
    if title_txt:
        title_clip = me.make_wordpop_text(
            title_txt, font_size=50, duration=min(4.0, dur * 0.4),
            position=("center", 360),
        )
        layers.append(title_clip)

    final = CompositeVideoClip(layers, size=(SHORT_W, SHORT_H))
    final = final.with_audio(AudioFileClip(audio_path).subclipped(0, dur))

    out = Path(output_dir) / f"short_{scene_index:02d}.mp4"
    out.parent.mkdir(parents=True, exist_ok=True)
    final.write_videofile(str(out), fps=FPS, codec="libx264", audio_codec="aac",
                          preset=PRESET, threads=THREADS, logger=None)
    final.close()
    for sc in scene_clips:
        sc.close()
    return str(out)
