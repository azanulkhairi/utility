"""
OpenStudio AI — Manga Image Generator
Adapted from D:\\Project\\youtube-book-ai\\image_generator.py (SDXL concept image pipeline)
but re-themed to a MANGA visual style: high-contrast black & white ink linework,
screen-tone shading, dramatic compositions, speed lines, and cel-shaded flat tones.

Two backends:
  1. Local SDXL (stabilityai/stable-diffusion-xl-base-1.0) if torch+diffusers present.
  2. ComfyUI / mock AI backend via render_engine's AIImageGenerator (used as fallback).

All generated images are cached per-prompt+seed so repeated scenes are stable.
"""

import hashlib
from pathlib import Path
import numpy as np
from PIL import Image

W = 1920
H = 1080

# Generate smaller for speed, then upscale to 1080p (matches source project).
GEN_W = 1024
GEN_H = 576

_pipe = None
_use_fp16 = False
try:
    import torch
    _use_fp16 = torch.cuda.is_available()
except Exception:
    _use_fp16 = False


# ═══════════════════════════════════════════════════════════════════════════════
#  MANGA STYLE PROMPT BUILDING
# ═══════════════════════════════════════════════════════════════════════════════

# Core manga aesthetic — placed FIRST so it is never clipped by CLIP's 77-token limit.
MANGA_PROMPT = (
    "manga panel art, black and white ink illustration, bold clean linework, "
    "high contrast, dramatic composition, dynamic perspective, "
    "screen tone shading, halftone texture, cel shading, "
    "expressive character faces, motion lines, shonen manga style, "
    "professional comic book art, no color, monochrome"
)

MANGA_NEGATIVE = (
    "color, colored, photorealistic, photo, 3d render, realistic, cinematic, live action, "
    "watercolor, oil painting, blurry, low quality, deformed, extra limbs, bad anatomy, "
    "malformed hands, too many fingers, text, watermark, signature, logo, "
    "gradient colors, soft pastel, desaturated dull gray"
)

# Manga genre / mood flavor layered on top of the core prompt.
MANGA_MOODS = {
    "curiosity": "mysterious atmosphere, wide eye close up, subtle intrigue, soft screentone background",
    "wonder": "awe inspiring wide shot, tiny figure before vast scene, light speed lines",
    "awe": "epic establishing panel, dramatic low angle, intense ink shadows",
    "anticipation": "tense build up, character silhouette, sharp diagonal lines",
    "reverence": "calm respectful scene, gentle falling petals, serene ink wash",
    "satisfaction": "warm resolution panel, content character smile, clean negative space",
    "urgency": "frantic action panel, extreme speed lines, aggressive motion, sweat drops",
    "inspiration": "hopeful hero shot, rising sun motif in ink, determined eyes",
    "aspiration": "dreamlike aspirational panel, starry ink sky, reaching pose",
    "mystery": "shadowed face, one visible eye, foggy ink background",
    "focus": "extreme close up on detail, intense concentration lines, sharp focus",
    "tension": "confrontation panel, opposing figures, harsh dividing shadow",
    "neutral": "clean narrative panel, balanced composition, light screentone",
}

# Setting descriptions reused from source (kept English so SDXL understands them).
MANGA_SETTING = {
    "library": "inside a grand library with tall bookshelves, warm reading nook",
    "office": "modern office desk with computer and plants, large window",
    "cafe": "cozy cafe interior with wooden tables and coffee cups",
    "classroom": "bright classroom with desks and blackboard",
    "bedroom": "peaceful bedroom with soft bed and window",
    "workspace": "organized desk with monitor, bookshelf and plants",
    "nature": "natural landscape with trees, mountains and clear sky",
    "mountain": "majestic snow capped mountain landscape",
    "forest": "deep tranquil forest with sunlight through leaves",
    "river": "serene river flowing through landscape",
    "beach": "tropical beach with white sand and palm trees",
    "city": "bustling modern city street with buildings",
    "night_city": "city at night with neon signs and wet streets",
    "street": "charming tree lined street with warm sunlight",
    "park": "park with green grass and flowering trees",
    "garden": "elegant garden with flowers and fountain",
    "temple": "ancient temple with stone pillars",
    "japanese_room": "traditional japanese room with tatami and shoji screens",
    "rooftop": "city rooftop terrace with panoramic view, sunset",
    "space": "deep space with stars and planets, cosmic",
    "abstract": "abstract ink shapes and flowing lines, artistic",
}


def _clip_prompt(prompt, max_chars=240):
    if len(prompt) <= max_chars:
        return prompt
    return prompt[:max_chars].rsplit(" ", 1)[0]


def build_prompt(vis_description, setting=None, mood=None, tone=None):
    """Build a manga-style SDXL prompt.

    vis_description: short subject description (kept <=15 words for CLIP safety)
    setting: key into MANGA_SETTING
    mood: key into MANGA_MOODS (driven by shot emotion)
    tone: optional extra tone word
    """
    if vis_description:
        words = vis_description.split()
        vis_description = " ".join(words[:15])

    parts = [MANGA_PROMPT]
    if vis_description:
        parts.append(vis_description)
    if setting and setting in MANGA_SETTING:
        parts.append(MANGA_SETTING[setting])
    if mood and mood in MANGA_MOODS:
        parts.append(MANGA_MOODS[mood])
    if tone:
        parts.append(tone)
    return _clip_prompt(". ".join(parts))


def build_negative_prompt():
    return MANGA_NEGATIVE


# ═══════════════════════════════════════════════════════════════════════════════
#  SDXL BACKEND
# ═══════════════════════════════════════════════════════════════════════════════

def _get_pipe():
    global _pipe
    if _pipe is not None:
        return _pipe
    try:
        import torch
        from diffusers import StableDiffusionXLPipeline
        from diffusers import DPMSolverMultistepScheduler
    except Exception as e:
        print(f"[Manga] diffusers/torch not available: {e}")
        return None
    model_id = "stabilityai/stable-diffusion-xl-base-1.0"
    dtype = torch.float16 if _use_fp16 else torch.float32
    variant = "fp16" if _use_fp16 else None
    _pipe = StableDiffusionXLPipeline.from_pretrained(
        model_id, torch_dtype=dtype, variant=variant, use_safetensors=True,
    )
    _pipe.scheduler = DPMSolverMultistepScheduler.from_config(
        _pipe.scheduler.config, use_karras_sigmas=True
    )
    if torch.cuda.is_available():
        _pipe = _pipe.to("cuda")
        try:
            _pipe.enable_xformers_memory_efficient_attention()
        except Exception:
            pass
    _pipe.enable_vae_slicing()
    _pipe.enable_attention_slicing()
    return _pipe


def generate_image(prompt, negative_prompt=None, num_inference_steps=30,
                   guidance_scale=7.0, seed=None):
    pipe = _get_pipe()
    if pipe is None:
        return None
    if negative_prompt is None:
        negative_prompt = build_negative_prompt()
    generator = None
    if seed is not None:
        import torch
        device = "cuda" if torch.cuda.is_available() else "cpu"
        generator = torch.Generator(device).manual_seed(seed)

    image = pipe(
        prompt=prompt,
        negative_prompt=negative_prompt,
        num_inference_steps=num_inference_steps,
        guidance_scale=guidance_scale,
        generator=generator,
        height=GEN_H,
        width=GEN_W,
    ).images[0]
    if image.size != (W, H):
        image = image.resize((W, H), Image.LANCZOS)
    return image


def generate_from_plan(plan, seed=None):
    """Generate a manga image from a plan-like object (has vis_description / setting / mood)."""
    vis_description = getattr(plan, "vis_description", "") or getattr(plan, "text_content", "")
    setting = getattr(plan, "visual_theme", None) or getattr(plan, "setting", None)
    mood = getattr(plan, "mood", None) or getattr(plan, "emotion", None)
    tone = getattr(plan, "tone", None)

    prompt = build_prompt(vis_description, setting=setting, mood=mood, tone=tone)

    cache_dir = Path(__file__).parent / "output" / "_manga_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    key = hashlib.md5((prompt + f"_s{seed}").encode("utf-8")).hexdigest()[:16]
    cache_path = cache_dir / f"{key}.png"
    if cache_path.exists():
        return Image.open(cache_path).convert("RGBA")

    img = generate_image(prompt, seed=seed)
    if img is None:
        return None
    img.save(cache_path, "PNG")
    return img.convert("RGBA")


# ═══════════════════════════════════════════════════════════════════════════════
#  RENDER-ENGINE BACKEND (ComfyUI / mock) — used when SDXL is unavailable
# ═══════════════════════════════════════════════════════════════════════════════

def generate_from_shot(shot, cache_key=None):
    """Generate a manga image from a render_engine shot dict.

    Returns a numpy RGB array (H, W, 3) at 1080p, or None.
    """
    shot_id = shot.get("id", shot.get("shotId", "unknown"))
    setting = shot.get("setting") or shot.get("sceneName", "")
    mood = shot.get("mood") or shot.get("emotion", "neutral")
    desc = shot.get("description", "")
    subtitles = shot.get("subtitles", [])
    sub_text = " ".join(s.get("text", "") for s in subtitles) if subtitles else ""
    vis_description = (sub_text or desc)[:120]

    prompt = build_prompt(vis_description, setting=setting, mood=mood)

    if cache_key is None:
        cache_key = f"manga_{shot_id}"

    # Try render_engine's AI backend (ComfyUI / mock).
    try:
        from ai_image_generator import AIImageGenerator
        gen = AIImageGenerator()
        img = gen.generate(prompt, cache_key=cache_key, emotion=mood,
                           style="manga black and white comic", use_llm=False)
        if img is not None:
            import cv2
            if img.shape[:2] != (H, W):
                img = cv2.resize(img, (W, H), interpolation=cv2.INTER_LANCZOS4)
            print(f"[Manga] AI backend image for {shot_id}")
            return img
    except Exception as e:
        print(f"[Manga] AI backend failed: {e}")

    # Local SDXL.
    plan = type("obj", (object,), {
        "vis_description": vis_description,
        "visual_theme": setting,
        "mood": mood,
        "tone": None,
    })()
    seed = hash(shot_id) & 0x7FFFFFFF
    img = generate_from_plan(plan, seed=seed)
    if img is not None:
        return np.array(img.convert("RGB"))
    return None


if __name__ == "__main__":
    # Quick self-test: generate one manga panel procedurally (no SDXL needed).
    from manga_render import make_manga_panel_pil
    test = make_manga_panel_pil("A determined hero stands on a cliff at sunrise",
                                mood="inspiration", size=(W, H))
    out = Path(__file__).parent / "output" / "_manga_cache" / "selftest.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    test.save(out, "PNG")
    print(f"[Manga] self-test panel saved -> {out}")
