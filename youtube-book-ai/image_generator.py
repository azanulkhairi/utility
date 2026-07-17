import torch
from diffusers import StableDiffusionXLPipeline
from diffusers import DPMSolverMultistepScheduler
from PIL import Image
import numpy as np
from pathlib import Path

W = 1920
H = 1080

# Resolusi generate lebih kecil untuk kecepatan, lalu upscale ke 1080p.
GEN_W = 1024
GEN_H = 576

_pipe = None
_use_fp16 = torch.cuda.is_available()


def _get_pipe():
    global _pipe
    if _pipe is not None:
        return _pipe
    model_id = "stabilityai/stable-diffusion-xl-base-1.0"
    dtype = torch.float16 if _use_fp16 else torch.float32
    variant = "fp16" if _use_fp16 else None
    _pipe = StableDiffusionXLPipeline.from_pretrained(
        model_id,
        torch_dtype=dtype,
        variant=variant,
        use_safetensors=True,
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


STYLE_MAP = {
    "library": "inside a grand library with tall wooden bookshelves, warm lighting, cozy reading nook",
    "office": "modern office with desk, computer, plants, large window, clean professional atmosphere",
    "cafe": "cozy cafe interior with wooden tables, coffee cups, warm ambient lighting",
    "classroom": "bright classroom with desks, blackboard, large windows, educational atmosphere",
    "bedroom": "peaceful bedroom with soft bed, warm lamp, window with curtains, serene atmosphere",
    "workspace": "organized workspace with desk, monitor, bookshelf, plants, clean minimal design",
    "nature": "beautiful natural landscape with lush green trees, mountains in background, clear sky",
    "mountain": "majestic mountain landscape with snow capped peaks, pine trees, dramatic sky",
    "forest": "deep tranquil forest with tall trees, soft sunlight filtering through leaves, mossy ground",
    "river": "serene river flowing through landscape, clear water, trees on banks, peaceful nature scene",
    "beach": "tropical beach with white sand, clear turquoise water, palm trees, sunny sky",
    "desert": "vast desert landscape with golden sand dunes, bright blue sky, warm sunlight",
    "snow": "peaceful winter landscape with fresh snow covered trees, cabin, soft snowfall",
    "city": "bustling modern city street with buildings, street lamps, sidewalk, urban atmosphere",
    "night_city": "vibrant city at night with neon lights, illuminated buildings, reflections on wet streets",
    "street": "charming street lined with trees and buildings, warm sunlight, peaceful urban scene",
    "park": "beautiful park with green grass, flowering trees, bench, pond, peaceful afternoon",
    "garden": "elegant garden with colorful flowers, fountain, manicured hedges, peaceful atmosphere",
    "temple": "ancient temple with traditional architecture, stone pillars, serene spiritual atmosphere",
    "japanese_room": "traditional japanese room with tatami mats, shoji screens, minimal elegant design",
    "traditional_village": "charming traditional village with houses, cobblestone path, rural atmosphere",
    "modern_house": "modern minimalist house with large windows, clean architecture, suburban setting",
    "farm": "peaceful farm landscape with barn, green fields, fence, blue sky with clouds",
    "airport": "modern airport terminal with large windows, departure boards, travelers, sleek design",
    "train_station": "grand train station with high ceiling, clock, platforms, travelers, architectural detail",
    "subway": "modern subway station with sleek trains, platform, lighting, urban transit atmosphere",
    "rooftop": "city rooftop terrace with plants, seating area, panoramic city view, sunset lighting",
    "museum": "spacious museum gallery with art on walls, pedestals, track lighting, elegant atmosphere",
    "laboratory": "modern scientific laboratory with equipment, microscopes, clean white surfaces, blue lighting",
    "startup_office": "trendy startup office with open plan, bean bags, standing desks, creative atmosphere",
    "university": "prestigious university campus with historic buildings, fountain, green lawn, academic atmosphere",
    "book_store": "cozy independent bookstore with floor to ceiling bookshelves, reading nooks, warm lighting",
    "gym": "modern gym with exercise equipment, mirrors, clean floor, bright lighting, athletic atmosphere",
    "hospital": "clean modern hospital room with bed, medical equipment, window, calm atmosphere",
    "sky": "expansive sky view with dramatic clouds, warm sunlight breaking through, aerial perspective",
    "sunset": "beautiful sunset over landscape, warm golden and orange colors, silhouettes, peaceful",
    "space": "deep space scene with stars, nebula, planets, cosmic colors, vast universe",
    "technology_grid": "abstract technology network with glowing data streams, digital grid, futuristic blue tones",
    "financial_dashboard": "modern financial dashboard showing charts, graphs, data visualization on screens",
    "abstract": "soft abstract art with flowing shapes, gentle gradients, modern artistic style",
}

PALETTE_PROMPTS = {
    "warm_orange": "warm orange amber tones, golden hour lighting, cozy atmosphere",
    "cold_blue": "cool blue tones, crisp atmosphere, clean professional look",
    "vintage": "vintage sepia tones, retro atmosphere, nostalgic feeling",
    "pastel": "soft pastel colors, gentle lighting, dreamy atmosphere",
    "earth_tone": "natural earth tones, warm browns and greens, organic feel",
    "dark_theme": "dark moody atmosphere, dramatic shadows, mysterious",
    "monochrome": "monochrome grayscale, elegant black and white, high contrast",
    "autumn": "autumn colors, warm oranges and reds, golden hour, falling leaves",
    "spring": "spring colors, fresh greens, blooming flowers, soft sunlight",
    "cyberpunk": "cyberpunk style, neon lights, dark urban, futuristic glows",
    "minimal_white": "clean minimalist white, bright airy, Scandinavian design",
    "cream": "warm cream tones, soft beige, elegant neutral palette",
    "nordic": "nordic style, clean cool tones, minimalist, natural light",
    "golden_hour": "golden hour sunlight, warm glow, magical atmosphere",
    "sunset": "sunset colors, orange pink purple gradient, warm dramatic sky",
    "night": "night scene, deep blues, moonlight, stars, dark atmosphere",
    "neon": "neon lighting, bright colors, vibrant glow, night atmosphere",
}

ATMOSPHERE_PROMPTS = {
    "rain": "rainy atmosphere, wet surfaces, raindrops, moody dramatic weather",
    "snow": "snowing, winter weather, snowflakes, white landscape",
    "fog": "foggy misty atmosphere, reduced visibility, mysterious mood",
    "cloudy": "overcast sky, soft diffused lighting, cloudy weather",
    "storm": "storm clouds, dramatic sky, lightning, turbulent weather",
    "moonlight": "moonlit scene, silver blue light, night atmosphere, ethereal",
    "sunny": "bright sunny day, clear sky, warm sunlight, vibrant colors",
    "golden_hour": "golden hour, warm sunlight, long shadows, magical lighting",
    "morning": "early morning, soft light, fresh atmosphere, dew",
}


CARTOON_PROMPT = (
    "original adult cartoon style, rough hand-drawn sketch, sketchy ink outline, "
    "vibrant colorful palette, rich saturated colors, bold flat colors, "
    "exaggerated weird original characters, absurd comedic expression, "
    "unique character designs, no copyrighted likeness"
)

CARTOON_NEGATIVE = (
    "photorealistic, photo, 3d render, realistic, cinematic, live action, "
    "disney pixar, polished vector, smooth cel-shaded, "
    "oil painting, watercolor, blurry, low quality, deformed, extra limbs, "
    "monochrome, grayscale, black and white, desaturated, dull muted colors, "
    "bad anatomy, text, watermark, signature, copyrighted character likeness"
)


def _clip_prompt(prompt, max_chars=240):
    """Batasi panjang prompt agar tidak melebihi limit token CLIP (~77 token)."""
    if len(prompt) <= max_chars:
        return prompt
    return prompt[:max_chars].rsplit(" ", 1)[0]


def build_prompt(vis_description, theme=None, palette=None, atmosphere=None, cartoon=False):
    # Batasi vis_description agar total prompt tetap singkat & konkret (CLIP 77 token).
    # Terlalu panjang -> SDXL abstrak. 15 kata cukup untuk subjek jelas.
    if vis_description:
        words = vis_description.split()
        vis_description = " ".join(words[:15])
    # PENTING: letakkan style kartun DI DEPAN agar tidak terpotong CLIP (limit 77 token).
    parts = []
    if cartoon:
        parts.append(CARTOON_PROMPT)
        parts.append("bold outlines, flat colors,")

    parts.append(vis_description)

    if theme and theme in STYLE_MAP:
        parts.append(STYLE_MAP[theme])

    if palette and palette in PALETTE_PROMPTS:
        parts.append(PALETTE_PROMPTS[palette])

    if atmosphere and atmosphere in ATMOSPHERE_PROMPTS:
        parts.append(ATMOSPHERE_PROMPTS[atmosphere])
        parts.append("bold outlines, vibrant flat colors")
    else:
        parts.append("high quality, detailed, vibrant colorful illustration, rich saturated palette")
    return _clip_prompt(". ".join(parts))


def build_negative_prompt(cartoon=False):
    if cartoon:
        return CARTOON_NEGATIVE
    return (
        "blurry, low quality, distorted, deformed, ugly, bad anatomy, "
        "bad proportions, extra limbs, cloned face, disfigured, gross proportions, "
        "malformed limbs, missing arms, missing legs, extra arms, extra legs, "
        "fused fingers, too many fingers, long neck, text, watermark, signature"
    )


def generate_image(prompt, negative_prompt=None, num_inference_steps=30, guidance_scale=7.0, seed=None, cartoon=False):
    pipe = _get_pipe()
    if negative_prompt is None:
        negative_prompt = build_negative_prompt(cartoon)
    if seed is not None:
        device = "cuda" if torch.cuda.is_available() else "cpu"
        generator = torch.Generator(device).manual_seed(seed)
    else:
        generator = None

    image = pipe(
        prompt=prompt,
        negative_prompt=negative_prompt,
        num_inference_steps=num_inference_steps,
        guidance_scale=guidance_scale,
        generator=generator,
        height=GEN_H,
        width=GEN_W,
        cross_attention_kwargs=None,
    ).images[0]

    # Upscale ke 1080p agar cocok dengan pipeline video
    if image.size != (W, H):
        image = image.resize((W, H), Image.LANCZOS)
    return image


def generate_from_plan(plan, seed=None, cartoon=False):
    vis_description = getattr(plan, "vis_description", "") or ""
    theme = getattr(plan, "visual_theme", None)
    palette = getattr(plan, "color_palette", None)
    atmosphere = getattr(plan, "atmosphere", None)

    prompt = build_prompt(vis_description, theme, palette, atmosphere, cartoon=cartoon)

    # Cache berdasarkan hash prompt + seed supaya tiap scene (seed beda) dapat
    # gambar berbeda meski prompt sama (hindari scene berulang dalam 1 chapter).
    import hashlib
    cache_dir = Path(__file__).parent / "output" / "_sdxl_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    key = hashlib.md5((prompt + ("_cartoon" if cartoon else "") + f"_s{seed}").encode("utf-8")).hexdigest()[:16]
    cache_path = cache_dir / f"{key}.png"
    if cache_path.exists():
        return Image.open(cache_path).convert("RGBA")

    img = generate_image(prompt, seed=seed, cartoon=cartoon)
    img.save(cache_path, "PNG")
    return img.convert("RGBA")
