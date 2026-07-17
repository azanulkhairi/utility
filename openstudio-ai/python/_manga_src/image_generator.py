"""
Shim for _manga_src.advanced / fallback_renderer.
Provides generate_from_plan(plan, seed, cartoon) returning a manga-styled PIL image.
Uses the project's manga_image_generator (SDXL-local / ComfyUI) when available,
otherwise returns None so callers fall back to procedural scene_illustrator composers.
"""

from pathlib import Path
import numpy as np
from PIL import Image

W = 1920
H = 1080
GEN_W = 1024
GEN_H = 576


def generate_from_plan(plan, seed=None, cartoon=False):
    """Return a PIL RGBA 1080p manga image for the given plan, or None."""
    try:
        import sys
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
        from manga_image_generator import generate_from_plan as _gen
        img = _gen(plan, seed=seed)
        if img is not None:
            return img
    except Exception as e:
        print(f"[_manga_src.image_generator] manga SDXL failed: {e}")
    return None


def generate_image(prompt, negative_prompt=None, num_inference_steps=30,
                   guidance_scale=7.0, seed=None, cartoon=False):
    return None
