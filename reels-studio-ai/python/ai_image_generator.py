"""
Reels Studio AI — AI Image Generator v1.0 (Facebook Reels Optimized)
Backends:
  1. Local Stable Diffusion (diffusers) — GPU, gratis
  2. Local ComfyUI (localhost:8188) — fallback
  3. Enhanced scene composition — last resort

Default resolution: 1080x1920 (9:16 vertical for Reels)
"""

import os, math, random, time, hashlib
import numpy as np
import cv2

# Load keys from project-root .env (no-op if already in the environment).
try:
    from dotenv_loader import load_env
    load_env()
except Exception:
    pass

COMFYUI_URL = os.environ.get("COMFYUI_URL", "")
SD_MODEL = os.environ.get("SD_MODEL", "stabilityai/sd-turbo")

IMAGE_WIDTH = 1080
IMAGE_HEIGHT = 1920

_cache: dict[str, np.ndarray] = {}
_used_seeds: set[int] = set()

# ── Diffusers Pipeline (loaded lazily) ─────────────────────────────────────

_pipe = None

def _load_sd_pipeline():
    global _pipe
    if _pipe is not None:
        return _pipe
    try:
        import torch
        from diffusers import StableDiffusionPipeline
        print(f"[AIImage] Loading SD model: {SD_MODEL}...")
        t0 = time.time()
        _pipe = StableDiffusionPipeline.from_pretrained(
            SD_MODEL,
            torch_dtype=torch.float16,
            variant="fp16",
            safety_checker=None,
            requires_safety_checker=False,
        )
        if torch.cuda.is_available():
            _pipe = _pipe.to("cuda")
        print(f"[AIImage] SD loaded in {time.time()-t0:.1f}s")
    except Exception as e:
        print(f"[AIImage] SD load failed: {e}")
        _pipe = False
    return _pipe if _pipe else None


def _generate_sd(prompt, negative_prompt="", width=IMAGE_WIDTH, height=IMAGE_HEIGHT):
    """Generate image using local Stable Diffusion (SD-Turbo, 4 steps) with timeout.
    Uses correct 9:16 aspect ratio generation + LANCZOS upscale to target resolution."""
    pipe = _load_sd_pipeline()
    if pipe is None or pipe is False:
        return None

    try:
        import torch
        import threading
        # Generate at 9:16 aspect ratio for Reels (not 16:9 landscape!)
        gen_w, gen_h = 544, 960
        generator = torch.Generator(device="cuda" if torch.cuda.is_available() else "cpu")
        generator.manual_seed(_fresh_seed())

        result_container = []
        error_container = []

        def run_inference():
            try:
                r = pipe(
                    prompt=prompt,
                    negative_prompt=negative_prompt or "low quality, blurry, distorted, ugly, bad anatomy, watermark, text",
                    width=gen_w,
                    height=gen_h,
                    num_inference_steps=4,
                    guidance_scale=4.5,
                    generator=generator,
                )
                result_container.append(r)
            except Exception as e:
                error_container.append(e)

        t = threading.Thread(target=run_inference)
        t.daemon = True
        t.start()
        t.join(timeout=45)

        if t.is_alive():
            print(f"[AIImage] SD inference TIMEOUT (>45s), falling back to scene composition")
            return None

        if error_container:
            raise error_container[0]

        if not result_container:
            return None

        result = result_container[0]
        img = result.images[0]
        img = np.array(img)
        img = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
        # Smart upscale to target 1080x1920 using LANCZOS
        img = cv2.resize(img, (width, height), interpolation=cv2.INTER_LANCZOS4)
        return cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    except Exception as e:
        print(f"[AIImage] SD inference failed: {e}")
        return None


# ── Scene Composition (v2 fallback) ───────────────────────────────────────

def _smooth_noise(w, h, scale=0.05, seed=42):
    rng = random.Random(seed)
    base = np.zeros((h, w), dtype=np.float32)
    pts = [(rng.random(), rng.random(), rng.random() * 0.5 + 0.3) for _ in range(8)]
    Y, X = np.mgrid[0:h, 0:w]
    for px, py, amp in pts:
        dx = (X / w - px)
        dy = (Y / h - py)
        dist = np.sqrt(dx**2 + dy**2)
        base += amp * np.exp(-dist * 5)
    base = (base / base.max()).clip(0, 1) if base.max() > 0 else base
    return base


def _draw_mountain(frame, w, h, color, peak_y, peak_h):
    pts = np.array([[0, h], [w // 2, peak_y - peak_h], [w, h]], np.int32)
    cv2.fillPoly(frame, [pts], color)
    snow_pts = np.array([
        [w // 2 - 30, peak_y - peak_h + 20],
        [w // 2, peak_y - peak_h],
        [w // 2 + 30, peak_y - peak_h + 20]
    ], np.int32)
    cv2.fillPoly(frame, [snow_pts], (255, 255, 255))


def _draw_tree(frame, x, ground_y, h, trunk_color, leaf_color):
    cv2.rectangle(frame, (x - 5, ground_y - h), (x + 5, ground_y), trunk_color, -1)
    cv2.circle(frame, (x, ground_y - h - 15), 20, leaf_color, -1)
    cv2.circle(frame, (x - 12, ground_y - h + 5), 15, leaf_color, -1)
    cv2.circle(frame, (x + 12, ground_y - h + 5), 15, leaf_color, -1)


def _draw_building(frame, x, ground_y, w, bh, color):
    cv2.rectangle(frame, (x, ground_y - bh), (x + w, ground_y), color, -1)
    cv2.rectangle(frame, (x, ground_y - bh), (x + w, ground_y), (60, 60, 60), 2)
    for row in range(bh // 40):
        for col in range(w // 30):
            wx = x + 10 + col * 30
            wy = ground_y - bh + 10 + row * 40
            if wx + 15 < x + w and wy + 20 < ground_y:
                bright = 180 + random.randint(-30, 30)
                cv2.rectangle(frame, (wx, wy), (wx + 15, wy + 20), (bright, bright, 180), -1)


def _generate_scene_composition(prompt, w, h):
    rng = random.Random(hash(prompt) & 0x7FFFFFFF)
    prompt_lower = prompt.lower()
    frame = np.zeros((h, w, 3), dtype=np.uint8)

    is_nature = any(w in prompt_lower for w in ["mountain", "nature", "landscape", "forest", "ocean", "sunset", "tree", "river", "beach", "lake", "sky", "field", "garden"])
    is_city = any(w in prompt_lower for w in ["city", "urban", "building", "architecture", "street", "downtown", "skyline", "skyscraper"])
    is_people = any(w in prompt_lower for w in ["person", "people", "face", "portrait", "character", "human", "man", "woman", "child", "crowd"])
    is_interior = any(w in prompt_lower for w in ["room", "office", "home", "house", "indoor", "kitchen", "living", "bedroom"])
    is_tech = any(w in prompt_lower for w in ["tech", "computer", "robot", "ai", "digital", "network", "code", "future", "cyber"])
    is_space = any(w in prompt_lower for w in ["space", "galaxy", "star", "planet", "moon", "cosmos", "universe", "astronaut"])
    is_abstract = any(w in prompt_lower for w in ["abstract", "concept", "idea", "creative", "innovation", "mind", "thought", "brain"])

    if is_nature:
        for y in range(h):
            t = y / h
            frame[y] = (int(80 + 100 * (1 - t)), int(120 + 100 * (1 - t)), int(180 + 60 * (1 - t)))
        sun_center = (w // 4 + rng.randint(0, 200), int(h * 0.25))
        sun_r = 40 + rng.randint(0, 20)
        cv2.circle(frame, sun_center, sun_r, (255, 220, 100), -1)
        for gr in range(sun_r + 10, sun_r + 60, 10):
            alpha = max(0, 1 - (gr - sun_r) / 60)
            cv2.circle(frame, sun_center, gr, (255, 220, 100, int(alpha * 40)), 2)
        mountains = [(h - 100 - rng.randint(50, 150), 0.6 + rng.random() * 0.3),
                     (h - 150 - rng.randint(30, 100), 0.4 + rng.random() * 0.3)]
        for i, (peak_y, scale) in enumerate(mountains):
            cs = 0.5 + i * 0.15
            _draw_mountain(frame, w, h, (int(80*cs), int(110*cs), int(70*cs)), peak_y, int(300*scale))
        ground_y = h - 80
        cv2.rectangle(frame, (0, ground_y), (w, h), (60+rng.randint(0,30), 100+rng.randint(0,30), 50+rng.randint(0,20)), -1)
        for i in range(3 + rng.randint(0, 3)):
            _draw_tree(frame, rng.randint(50, w-50), ground_y, 60+rng.randint(0,60),
                       (80+rng.randint(0,30), 50+rng.randint(0,20), 30+rng.randint(0,10)),
                       (40+rng.randint(0,40), 120+rng.randint(0,40), 40+rng.randint(0,30)))

    elif is_city:
        for y in range(h):
            t = y / h
            frame[y] = (int(40 + 80 * (1-t)), int(60 + 80 * (1-t)), int(100 + 100 * (1-t)))
        ground_y = h - 50
        for i in range(8 + rng.randint(0, 5)):
            bx = int(w * i / 8) + rng.randint(-10, 10)
            bw = 40 + rng.randint(0, 80)
            bh = 80 + rng.randint(0, 250)
            bri = 100 + rng.randint(0, 60)
            _draw_building(frame, bx, ground_y, bw, bh, (bri, bri, bri+20))
        cv2.rectangle(frame, (0, ground_y), (w, h), (50, 50, 60), -1)
        for i in range(20):
            cv2.circle(frame, (rng.randint(0, w), rng.randint(0, ground_y)), 2, (255, 200, 100), -1)

    elif is_people or is_abstract:
        for y in range(h):
            t = y / h
            frame[y] = (int(180+40*(1-t)), int(150+40*(1-t)), int(160+40*(1-t)))
        for gr in range(50, 300, 30):
            alpha = max(0, 0.15 - gr/3000)
            cv2.circle(frame, (w//2, h//2), gr, (255, 220, 180, int(alpha*255)), 2)
        cx, cy = w//2, h//2
        for i in range(60):
            angle = i * 0.1047 + rng.random() * 0.1
            radius = 100 + i * 5
            px = int(cx + radius * math.cos(angle))
            py = int(cy + radius * math.sin(angle))
            if 0 <= px < w and 0 <= py < h:
                cv2.circle(frame, (px, py), 3+rng.randint(0,4),
                           (200+rng.randint(0,55), 180+rng.randint(0,40), 150+rng.randint(0,30)), -1)

    elif is_interior:
        for y in range(h):
            t = y / h
            frame[y] = (int(180+40*t), int(150+30*t), int(120+20*t))
        floor_y = int(h * 0.7)
        cv2.rectangle(frame, (0, floor_y), (w, h), (120, 90, 70), -1)
        win_x, win_y = w//4, int(h*0.15)
        cv2.rectangle(frame, (win_x, win_y), (win_x+w//3, win_y+int(h*0.4)), (100, 140, 200), -1)
        cv2.rectangle(frame, (win_x, win_y), (win_x+w//3, win_y+int(h*0.4)), (80, 80, 80), 3)

    elif is_tech:
        for y in range(h):
            t = y / h
            frame[y] = (int(30+50*t), int(30+60*t), int(60+80*t))
        for i in range(12):
            x = int(w*i/12)
            a = 0.15 + 0.10 * math.sin(i*1.3)
            cv2.line(frame, (x,0), (x,h), (0, int(150*a), int(220*a)), 2)
        for i in range(8):
            y = int(h*i/8)
            a = 0.15 + 0.10 * math.sin(i*1.7)
            cv2.line(frame, (0,y), (w,y), (0, int(150*a), int(220*a)), 2)
        for gr in range(100, 0, -20):
            a = 0.05 + 0.02*(100-gr)/100
            cv2.circle(frame, (w//2, h//2), gr, (0, int(100*a), int(200*a)), -1)
        for i in range(8):
            nx, ny = rng.randint(50, w-50), rng.randint(50, h-50)
            cv2.circle(frame, (nx,ny), 12, (0, 180+rng.randint(0,75), 220+rng.randint(0,35)), 2)
            cv2.circle(frame, (nx,ny), 6, (0, 200, 255), -1)

    elif is_space:
        frame = np.ones((h, w, 3), dtype=np.uint8) * 15
        nebula_colors = [(100, 50, 150), (80, 100, 160), (120, 80, 120), (60, 120, 180), (150, 80, 100)]
        for ncol in nebula_colors:
            ncx, ncy = rng.randint(0, w), rng.randint(0, h)
            for gr in range(350, 0, -25):
                a = max(0, 0.05*(350-gr)/350)
                cv2.circle(frame, (ncx, ncy), gr,
                           (min(255,int(ncol[0]*(1+a*0.5))), min(255,int(ncol[1]*(1+a*0.5))), min(255,int(ncol[2]*(1+a*0.5)))), -1)
        for i in range(500):
            sx, sy = rng.randint(0, w), rng.randint(0, h)
            sb = 180 + rng.randint(0, 75)
            cv2.circle(frame, (sx, sy), 1+rng.randint(0,3), (sb, sb, sb), -1)
            if rng.random() > 0.93:
                cv2.circle(frame, (sx, sy), 5, (255, 255, 240), -1)
                cv2.circle(frame, (sx, sy), 9, (255, 255, 240, 30), 2)
        pcx, pcy = w//2+rng.randint(-80,80), h//2+rng.randint(-50,50)
        pr = 130 + rng.randint(0, 70)
        pcol = (rng.randint(100,200), rng.randint(100,200), rng.randint(180,255))
        Y, X = np.mgrid[0:h, 0:w]
        dist = np.sqrt((X-pcx)**2 + (Y-pcy)**2)
        pmask = dist < pr
        for c in range(3):
            g = np.clip(1 - 0.3*(Y-pcy)/pr, 0.7, 1.3)
            frame[:,:,c] = np.where(pmask, np.clip(frame[:,:,c].astype(np.float32)+pcol[c]*g, 0, 255).astype(np.uint8), frame[:,:,c])
        cv2.ellipse(frame, (pcx, pcy), (pr+40, 20), 15, 0, 360, (200, 180, 240), 3)

    else:
        for y in range(h):
            t = y / h
            frame[y] = (int(30+100*(1-t)), int(40+80*(1-t)), int(80+120*(1-t)))

    # Brightness boost for dark scenes
    mean_b = np.mean(frame)
    if mean_b < 50:
        frame = np.clip(frame.astype(np.float32) + (50-mean_b)*0.5, 0, 255).astype(np.uint8)
    elif mean_b < 80:
        frame = np.clip(frame.astype(np.float32) + (80-mean_b)*0.3, 0, 255).astype(np.uint8)

    # Vignette
    Y, X = np.mgrid[0:h, 0:w]
    dx = X - w/2
    dy = Y - h/2
    dist = np.sqrt(dx*dx + dy*dy) / (w//2)
    v_strength = 0.15 if mean_b < 80 else 0.30
    vignette = np.clip(1 - v_strength * dist, 0, 1)
    for c in range(3):
        frame[:,:,c] = (frame[:,:,c].astype(np.float32) * vignette).astype(np.uint8)

    return frame


# ── Main Generator ─────────────────────────────────────────────────────────

class AIImageGenerator:
    """Free AI image generator: Local SD (diffusers) -> ComfyUI -> Scene comp."""

    def __init__(self, width=IMAGE_WIDTH, height=IMAGE_HEIGHT):
        self.width = width
        self.height = height
        self.comfyui_url = COMFYUI_URL
        self._ollama = None

    def _get_ollama(self):
        if self._ollama is None:
            try:
                from ollama_bridge import OllamaClient, get_ollama
                client = get_ollama()
                if client.check_health():
                    self._ollama = client
            except Exception:
                self._ollama = False
        return self._ollama if self._ollama else None

    def enrich_prompt(self, prompt, emotion="", style=""):
        """Use local LLM to enrich the image prompt."""
        llm = self._get_ollama()
        if llm is None:
            return prompt
        enriched = llm.generate_image_prompt(prompt, emotion, style)
        if enriched and len(enriched) > 20:
            print(f"[AIImage] LLM enriched: '{prompt[:40]}...' -> '{enriched[:60]}...'")
            return enriched
        return prompt

    def generate(self, prompt, negative_prompt="", style="", cache_key=None, use_sd=True, use_llm=True, emotion="", topic=""):
        topic_salt = hashlib.md5((topic or "").encode()).hexdigest()[:8] if topic else ""
        raw_key = cache_key or prompt[:100]
        key = f"{topic_salt}:{raw_key}" if topic_salt else raw_key
        if key in _cache:
            print(f"[AIImage] Cached '{prompt[:60]}...'")
            return _cache[key].copy()

        final_prompt = self.enrich_prompt(prompt, emotion, style) if use_llm else prompt
        img = None

        if use_sd:
            img = _generate_sd(final_prompt, negative_prompt, self.width, self.height)

        if img is None and self.comfyui_url:
            img = self._generate_comfyui(final_prompt, negative_prompt)

        if img is None:
            img = _generate_scene_composition(final_prompt, self.width, self.height)

        if img is not None:
            if img.shape[:2] != (self.height, self.width):
                img = cv2.resize(img, (self.width, self.height), interpolation=cv2.INTER_LANCZOS4)
            _cache[key] = img.copy()
        return img

    def clear_cache(self):
        _cache.clear()

    def _generate_comfyui(self, prompt, negative_prompt, timeout_total=15):
        try:
            import requests as req
            workflow = {
                "3": {"class_type": "KSampler", "inputs": {"seed": _fresh_seed(), "steps": 20, "cfg": 7.0,
                    "sampler_name": "euler", "scheduler": "normal", "denoise": 1.0,
                    "model": ["4", 0], "positive": ["6", 0], "negative": ["7", 0], "latent_image": ["5", 0]}},
                "4": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "sd_xl_base.safetensors"}},
                "5": {"class_type": "EmptyLatentImage", "inputs": {"width": self.width, "height": self.height, "batch_size": 1}},
                "6": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["4", 1]}},
                "7": {"class_type": "CLIPTextEncode", "inputs": {"text": negative_prompt, "clip": ["4", 1]}},
                "8": {"class_type": "VAEDecode", "inputs": {"samples": ["3", 0], "vae": ["4", 2]}},
                "9": {"class_type": "SaveImage", "inputs": {"filename_prefix": "opencode_", "images": ["8", 0]}},
            }
            import uuid
            client_id = str(uuid.uuid4())
            resp = req.post(f"{self.comfyui_url}/prompt", json={"prompt": workflow, "client_id": client_id}, timeout=timeout_total)
            if resp.status_code == 200:
                prompt_id = resp.json().get("prompt_id", "")
                print(f"[AIImage] ComfyUI: sent prompt_id={prompt_id}")
                start = time.time()
                for attempt in range(int(timeout_total)):
                    if time.time() - start > timeout_total:
                        break
                    time.sleep(1)
                    hist = req.get(f"{self.comfyui_url}/history/{prompt_id}", timeout=5)
                    if hist.status_code == 200 and hist.json():
                        outputs = hist.json().get(prompt_id, {}).get("outputs", {})
                        for node_id, node_out in outputs.items():
                            for img_data in node_out.get("images", []):
                                img_url = f"{self.comfyui_url}/view?filename={img_data['filename']}&subfolder={img_data.get('subfolder','')}&type={img_data.get('type','output')}"
                                img_resp = req.get(img_url, timeout=10)
                                if img_resp.status_code == 200:
                                    img_arr = np.frombuffer(img_resp.content, np.uint8)
                                    img = cv2.imdecode(img_arr, cv2.IMREAD_COLOR)
                                    if img is not None:
                                        return cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
                print(f"[AIImage] ComfyUI: no result after {timeout_total}s")
            else:
                print(f"[AIImage] ComfyUI error {resp.status_code}")
        except Exception as e:
            print(f"[AIImage] ComfyUI failed: {e}")
        return None


# ── Module-level API ──────────────────────────────────────────────────────

_default_generator: AIImageGenerator | None = None

def get_generator():
    global _default_generator
    if _default_generator is None:
        _default_generator = AIImageGenerator()
    return _default_generator

def generate_image(prompt, negative_prompt="", style="", cache_key=None, use_sd=True, use_llm=True, emotion="", topic=""):
    return get_generator().generate(prompt, negative_prompt, style, cache_key, use_sd=use_sd, use_llm=use_llm, emotion=emotion, topic=topic)


def _fresh_seed():
    seed = random.randint(1, 2**31 - 1)
    while seed in _used_seeds:
        seed = random.randint(1, 2**31 - 1)
    _used_seeds.add(seed)
    return seed


if __name__ == "__main__":
    import sys
    prompt = sys.argv[1] if len(sys.argv) > 1 else "a mountain landscape at sunset with trees"
    gen = AIImageGenerator()
    img = gen.generate(prompt)
    if img is not None:
        out = f"sd_{hash(prompt) & 0x7FFFFFFF}.png"
        cv2.imwrite(out, cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
        print(f"Saved: {out} ({img.shape[1]}x{img.shape[0]})")
