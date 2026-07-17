from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from moviepy import CompositeVideoClip, AudioFileClip, TextClip
from _manga_src.base import (
    BaseRenderer, attach_audio, W, H, FPS, PRESET, THREADS, _font_bold_path,
)
from _manga_src.fallback_renderer import make_fallback_clip
import motion_engine as me


def _title_font(size):
    fp = _font_bold_path()
    if fp:
        try:
            return ImageFont.truetype(fp, size)
        except Exception:
            pass
    return ImageFont.load_default()


def _title_width(text, font):
    bbox = font.getbbox(text)
    return bbox[2] - bbox[0] if bbox else len(text) * font.size * 0.6


def _fit_title_lines(text, max_width, start_size=54, max_lines=3):
    """Font adaptif: kecilkan otomatis agar title (bisa panjang) muat di 16:9."""
    words = text.split()
    if not words:
        return [""], 14
    for size in range(start_size, 12, -2):
        font = _title_font(size)
        lines, cur = [], []
        for w in words:
            cand = " ".join(cur + [w]) if cur else w
            if _title_width(cand, font) <= max_width:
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


def make_title_overlay(plan, duration):
    """Overlay judul point (inti gagasan) di bagian bawah 16:9, font adaptif."""
    text = getattr(plan, "text_content", "") or ""
    if not text:
        return None
    from moviepy import VideoClip
    margin = 80
    max_w = W - margin * 2
    lines, font_size = _fit_title_lines(text, max_w, 54, max_lines=3)
    tf = _title_font(font_size)
    line_h = int(font_size * 1.3)
    total_h = len(lines) * line_h
    block_y = H - total_h - 90  # dekat bawah, aman di 16:9

    def make_frame(t):
        import numpy as np
        img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(img, "RGBA")
        # gradient bawah agar teks terbaca
        for y in range(H - 200, H):
            a = int(150 * (y - (H - 200)) / 200)
            d.line([(0, y), (W, y)], fill=(0, 0, 0, a))
        for i, line in enumerate(lines):
            bbox = tf.getbbox(line)
            tw = bbox[2] - bbox[0]
            tx = (W - tw) // 2
            ty = block_y + i * line_h
            # outline tipis untuk keterbacaan
            d.text((tx - 2, ty), line, font=tf, fill=(0, 0, 0, 200))
            d.text((tx + 2, ty), line, font=tf, fill=(0, 0, 0, 200))
            d.text((tx, ty - 2), line, font=tf, fill=(0, 0, 0, 200))
            d.text((tx, ty + 2), line, font=tf, fill=(0, 0, 0, 200))
            d.text((tx, ty), line, font=tf, fill=(255, 255, 255, 255))
        return np.array(img)

    return VideoClip(make_frame, duration=duration)


_USE_SDXL = False
_CARTOON = False


def use_sdxl(enabled=True):
    global _USE_SDXL
    _USE_SDXL = enabled


def use_cartoon(enabled=True):
    global _CARTOON
    _CARTOON = enabled


def _generate_sdxl_base(plan, scene_index):
    """Generate gambar latar gratis via SDXL lokal (RTX 4070 SUPER)."""
    try:
        from _manga_src.image_generator import generate_from_plan
        img = generate_from_plan(plan, seed=scene_index, cartoon=_CARTOON)
        return img.convert("RGBA").resize((W, H), Image.LANCZOS)
    except Exception as e:
        print(f"[advanced] SDXL gagal, fallback prosedural: {e}")
        return None


class AdvancedIllustrationRenderer(BaseRenderer):
    """
    Renderer 'advanced': gambar AI (SDXL) sebagai latar + motion_engine
    (parallax, easing camera, animated prop, kinetic text). Semua lokal & gratis.
    """

    def render(self, plan, audio_path, output_dir, duration, scene_index=0, narration=None, size=None):
        if size is None:
            size = (W, H)
        base_img = None
        if _USE_SDXL:
            base_img = _generate_sdxl_base(plan, scene_index)
            if base_img is not None:
                base_img = base_img.resize(size, Image.LANCZOS)

        if base_img is None:
            # Fallback prosedural tapi tetap pakai camera rig (lebih halus dr ken burns)
            bg_clip = make_fallback_clip(duration, plan=plan, scene_index=scene_index,
                                         use_sdxl=False, size=size)
            # Tambahkan prop + kinetic jika ada teks
            layers = [bg_clip]
        else:
            bg_clip = me.build_advanced_clip(
                base_img, plan, duration, scene_index=scene_index,
                narration=narration, use_parallax=False, use_prop=False,
            )
            layers = [bg_clip]
            # Overlay judul point (inti gagasan) di bawah 16:9, font adaptif
            title_ov = make_title_overlay(plan, duration)
            if title_ov is not None:
                layers.append(title_ov)

        # NOTE: subtitle/teks TIDAK ditaris di sini agar tidak menumpuk/berulang.
        # Semua teks (subtitle) di-handle terpisah & sinkron di assemble_video.
        # Scene hanya berisi visual (parallax + prop + atmosphere).

        final = CompositeVideoClip(layers, size=size).with_duration(duration)
        final, audio = attach_audio(final, audio_path)

        out = Path(output_dir) / f"advanced_{scene_index:04d}.mp4"
        out.parent.mkdir(parents=True, exist_ok=True)
        final.write_videofile(
            str(out), fps=FPS, codec="libx264",
            audio_codec="aac", preset=PRESET, threads=THREADS, logger=None,
        )
        final.close()
        if audio:
            audio.close()
        return str(out)
