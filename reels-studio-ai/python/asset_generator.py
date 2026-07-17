"""
Reels Studio AI — Asset Generator v1.0 (Facebook Reels Optimized)
Generates synthetic but visually rich media assets for each shot in the timeline.
Produces 1080x1920 @ 30fps H.264 MP4 files (9:16 vertical for Reels).
"""

import json, os, math, random, subprocess, sys
from pathlib import Path
import numpy as np
import cv2

WIDTH, HEIGHT = 1080, 1920
FPS = 30
OUTPUT_DIR = None

# ── Scene Color Palettes (satisfaction-based with scene-specific twists) ───

SCENE_PALETTES = {
    "Opening Hook": {
        "bg": (200, 195, 210),
        "primary": (220, 190, 140),
        "secondary": (180, 150, 100),
        "accent": (255, 215, 100),
        "glow": (200, 170, 80),
        "particle": (240, 220, 170),
    },
    "Context Setting": {
        "bg": (195, 200, 215),
        "primary": (140, 180, 220),
        "secondary": (100, 140, 190),
        "accent": (180, 220, 255),
        "glow": (120, 160, 210),
        "particle": (180, 210, 240),
    },
    "Core Content 1": {
        "bg": (195, 205, 200),
        "primary": (140, 210, 170),
        "secondary": (100, 180, 140),
        "accent": (180, 255, 200),
        "glow": (120, 200, 150),
        "particle": (170, 230, 190),
    },
    "Core Content 2": {
        "bg": (205, 195, 210),
        "primary": (200, 150, 220),
        "secondary": (160, 110, 190),
        "accent": (230, 180, 255),
        "glow": (180, 130, 210),
        "particle": (210, 170, 240),
    },
    "Synthesis": {
        "bg": (200, 200, 190),
        "primary": (220, 180, 130),
        "secondary": (190, 150, 100),
        "accent": (255, 210, 150),
        "glow": (200, 160, 110),
        "particle": (230, 200, 160),
    },
    "Conclusion & CTA": {
        "bg": (210, 195, 190),
        "primary": (230, 140, 120),
        "secondary": (200, 110, 90),
        "accent": (255, 170, 140),
        "glow": (210, 120, 100),
        "particle": (240, 160, 140),
    }
}

DEFAULT_PALETTE = SCENE_PALETTES["Opening Hook"]

def get_palette(scene_name):
    for key in SCENE_PALETTES:
        if key.lower() in scene_name.lower():
            return SCENE_PALETTES[key]
    return DEFAULT_PALETTE

# ── Noise / Utility ────────────────────────────────────────────────────────

def fractal_noise(w, h, scale=0.05, octaves=4, persistence=0.5, rng=None):
    """Generate fractal Perlin-like noise for organic textures."""
    if rng is None:
        rng = random.Random(42)
    base = np.zeros((h, w), dtype=np.float32)
    amplitude = 1.0
    max_val = 0.0
    for o in range(octaves):
        freq = scale * (2 ** o)
        # Generate random gradient
        noise = np.random.randn(int(h * freq), int(w * freq)).astype(np.float32)
        noise = cv2.resize(noise, (w, h), interpolation=cv2.INTER_LINEAR)
        base += noise * amplitude
        max_val += amplitude
        amplitude *= persistence
    base = (base / max_val * 0.5 + 0.5).clip(0, 1)
    return base

def smooth_noise(w, h, rng=None):
    """Generate smooth gradient noise for backgrounds."""
    if rng is None:
        rng = random.Random(42)
    n = np.zeros((h, w), dtype=np.float32)
    pts = [(rng.random(), rng.random(), rng.random()) for _ in range(6)]
    for y in range(h):
        for x in range(w):
            val = 0.0
            for px, py, amp in pts:
                d = math.sqrt((x/w - px)**2 + (y/h - py)**2)
                val += amp * math.exp(-d * 4)
            n[y, x] = val
    return (n / n.max()).clip(0, 1) if n.max() > 0 else n

# ── Frame Generators ───────────────────────────────────────────────────────

def generate_footage_frame(t, duration, shot_type, movement, palette, seed):
    """
    Generate a 'footage' style frame — organic scene with depth layers.
    Uses gradients, shapes, and particle systems to simulate a real scene.
    """
    w, h = WIDTH, HEIGHT
    progress = t / max(duration, 0.1)
    rng = random.Random(seed)
    frame = np.zeros((h, w, 3), dtype=np.uint8)

    # Background gradient (vectorized)
    bg = palette["bg"]
    y_coords = np.arange(h, dtype=np.float32)
    blend = 0.3 * np.sin(y_coords * 0.002 + progress * 0.5)
    r_vals = np.clip(bg[0] * (1 + blend * 0.15), 0, 255).astype(np.uint8)
    g_vals = np.clip(bg[1] * (1 + blend * 0.15), 0, 255).astype(np.uint8)
    b_vals = np.clip(bg[2] * (1 + blend * 0.15), 0, 255).astype(np.uint8)
    frame = np.stack([np.tile(r_vals[:, None], w),
                      np.tile(g_vals[:, None], w),
                      np.tile(b_vals[:, None], w)], axis=2).astype(np.uint8)

    # Horizontal band / horizon
    horizon_y = int(h * (0.4 + 0.2 * math.sin(progress * 0.3)))
    band_color = tuple(int(c * 0.6) for c in palette["secondary"])
    cv2.rectangle(frame, (0, horizon_y - 80), (w, horizon_y + 80), band_color, -1)

    # Foreground geometric shapes
    num_objs = 6 + int(4 * math.sin(progress * 0.5))
    for i in range(num_objs):
        bx = int((i / num_objs) * w + 50 * math.sin(i * 2.7 + progress))
        by = horizon_y + 20 + int(30 * math.sin(i * 1.3 + progress * 0.7))
        bw = 60 + int(40 * math.sin(i * 3.1 + progress * 0.4))
        bh = 40 + int(60 * abs(math.sin(i * 2.3 + progress * 0.6)))
        col = tuple(int(c * (0.5 + 0.5 * abs(math.sin(i * 1.7 + progress * 0.3)))) for c in palette["secondary"])
        cv2.rectangle(frame, (bx, by - bh), (bx + bw, by), col, -1)
        hl = tuple(min(255, int(c * 1.3)) for c in col)
        cv2.rectangle(frame, (bx + 5, by - bh + 5), (bx + bw - 5, by - bh + 8), hl, -1)

    # Midground particles
    for i in range(30):
        px = int((i * 137.5 + t * 20 * (0.5 + 0.5 * math.sin(i))) % w)
        py = int((i * 97.3 + t * 10 * (0.5 + 0.5 * math.cos(i * 0.7))) % h)
        pr = 2 + int(3 * abs(math.sin(i * 4.1 + t)))
        pb = tuple(int(c * (0.4 + 0.6 * abs(math.sin(i * 2.3 + t * 0.5)))) for c in palette["particle"])
        cv2.circle(frame, (px, py), pr, pb, -1)
        gb = tuple(int(c * 0.3) for c in pb)
        cv2.circle(frame, (px, py), pr * 3, gb, -1)

    # Light rays
    for i in range(5):
        angle = progress * 0.2 + i * 1.256
        lx = w // 2 + int(200 * math.sin(angle))
        for j in range(0, h, 10):
            alpha = 0.02 * abs(math.sin(j * 0.02 + angle))
            cx = int(lx + (j / h) * 150 * math.sin(angle * 0.5))
            col = tuple(int(c * alpha) for c in palette["glow"])
            cv2.line(frame, (cx, j), (cx + 30, j), col, 1)

    # Vignette (vectorized)
    Y, X = np.mgrid[0:h, 0:w]
    dx = X - w//2
    dy = Y - h//2
    dist = np.sqrt(dx*dx + dy*dy) / (w//2)
    mask = dist > 0.6
    dark = (50 * (dist - 0.6) / 0.4).astype(np.int32)
    dark[~mask] = 0
    frame = np.clip(frame.astype(np.int32) - dark[:, :, None], 0, 255).astype(np.uint8)

    if shot_type == "Wide Shot (WS)" or shot_type == "wide":
        pass
    elif shot_type == "medium_close" or shot_type == "Medium Shot (MS)":
        frame = frame[h//4:3*h//4, w//4:3*w//4]
        frame = cv2.resize(frame, (w, h), interpolation=cv2.INTER_LANCZOS4)
    elif "close" in shot_type.lower():
        frame = frame[3*h//8:5*h//8, 3*w//8:5*w//8]
        frame = cv2.resize(frame, (w, h), interpolation=cv2.INTER_LANCZOS4)

    return frame


def generate_motion_graphic_frame(t, duration, shot_type, movement, palette, seed):
    """
    Generate a motion graphic style frame — typography, data viz, shapes.
    """
    w, h = WIDTH, HEIGHT
    progress = t / max(duration, 0.1)
    rng = random.Random(seed)
    frame = np.zeros((h, w, 3), dtype=np.uint8)

    # Dark gradient background (vectorized)
    bg = palette["bg"]
    y_alpha = 1.0 - 0.3 * (np.arange(h, dtype=np.float32) / h)
    r_vals = np.clip(bg[0] * y_alpha, 0, 255).astype(np.uint8)
    g_vals = np.clip(bg[1] * y_alpha, 0, 255).astype(np.uint8)
    b_vals = np.clip(bg[2] * y_alpha, 0, 255).astype(np.uint8)
    frame = np.stack([np.tile(r_vals[:, None], w),
                      np.tile(g_vals[:, None], w),
                      np.tile(b_vals[:, None], w)], axis=2).astype(np.uint8)

    # Animated grid lines
    for i in range(8):
        x = int((i / 8) * w + 20 * math.sin(progress * 0.5 + i))
        alpha = 0.05 + 0.05 * abs(math.sin(progress + i))
        col = tuple(int(c * alpha) for c in palette["secondary"])
        cv2.line(frame, (x, 0), (x, h), col, 1)
    for i in range(5):
        y = int((i / 5) * h + 20 * math.cos(progress * 0.3 + i))
        alpha = 0.05 + 0.05 * abs(math.cos(progress + i))
        col = tuple(int(c * alpha) for c in palette["secondary"])
        cv2.line(frame, (0, y), (w, y), col, 1)

    # Animated circles / data points
    for i in range(12):
        cx = int(w * (0.15 + 0.7 * ((i + 0.5) / 12)))
        cy = int(h * (0.3 + 0.5 * abs(math.sin(i * 2.1 + progress))))
        cr = 15 + int(20 * abs(math.sin(i * 3.7 + progress * 0.8)))
        alpha = 0.3 + 0.3 * abs(math.sin(i * 1.3 + progress * 0.5))
        col = tuple(int(c * alpha) for c in palette["primary"])
        cv2.circle(frame, (cx, cy), cr, col, 2)
        # Fill
        fill_alpha = 0.1 + 0.1 * abs(math.sin(i * 2.7 + progress))
        fill_col = tuple(int(c * fill_alpha) for c in palette["primary"])
        cv2.circle(frame, (cx, cy), cr - 3, fill_col, -1)

    # Animated bars (like a chart)
    for i in range(6):
        bx = 200 + i * 280
        bw = 180
        bh = int((50 + 200 * abs(math.sin(i * 4.3 + progress * 2)))) * int(h * 0.002)
        by = h - 150 - bh
        col = tuple(int(c * (0.5 + 0.5 * (i / 6))) for c in palette["accent"])
        cv2.rectangle(frame, (bx, by), (bx + bw, by + bh), col, -1)
        # Bar glow
        glow_col = tuple(int(c * 0.3) for c in col)
        cv2.rectangle(frame, (bx - 5, by - 5), (bx + bw + 5, by + bh + 5), glow_col, 2)

    # Geometric floating shapes
    for i in range(8):
        sx = int((i * 237.1 + t * 15 * (0.5 + 0.5 * math.sin(i * 1.1))) % w)
        sy = int((i * 173.5 + t * 8 * (0.5 + 0.5 * math.cos(i * 0.9))) % h)
        ss = 10 + int(20 * abs(math.sin(i * 3.3 + t * 0.3)))
        sa = 0.2 + 0.2 * abs(math.sin(i * 1.7 + t * 0.4))
        col = tuple(int(c * sa) for c in palette["particle"])
        pts = np.array([
            [sx, sy - ss],
            [sx + ss, sy],
            [sx, sy + ss],
            [sx - ss, sy]
        ], np.int32)
        cv2.fillPoly(frame, [pts], col)

    # Center accent line
    lx = w // 2
    line_len = int(200 + 100 * math.sin(progress * math.pi))
    line_alpha = 0.6 + 0.3 * math.sin(progress * 0.7)
    col = tuple(int(c * line_alpha) for c in palette["accent"])
    cv2.line(frame, (lx - line_len, h // 2), (lx + line_len, h // 2), col, 2)

    if "close" in shot_type.lower():
        frame = frame[h//4:3*h//4, w//4:3*w//4]
        frame = cv2.resize(frame, (w, h), interpolation=cv2.INTER_LANCZOS4)

    return frame


# ── Shot Type Mapper ──────────────────────────────────────────────────────

ASSET_GENERATORS = {
    "real_footage": generate_footage_frame,
    "local_footage": generate_footage_frame,
    "stock_footage": generate_footage_frame,
    "motion_graphic": generate_motion_graphic_frame,
}

def shot_variation_seed(shot_id, scene_name):
    """Deterministic seed per shot for consistent but varied visuals."""
    h = hash(f"{shot_id}_{scene_name}") & 0x7FFFFFFF
    return h


# ── Video Writing ──────────────────────────────────────────────────────────

FOURCC = cv2.VideoWriter_fourcc(*'mp4v')

def render_shot(shot, scene_name):
    """Render a single shot asset to an MP4 file."""
    shot_id = shot.get("id", "")
    duration = shot.get("duration", 5.0)
    shot_type = shot.get("shotType", "Wide Shot (WS)")
    movement = shot.get("movement", "static")
    asset_type = shot.get("assetType", "real_footage")
    palette = get_palette(scene_name)
    seed = shot_variation_seed(shot_id, scene_name)

    output_path = os.path.join(OUTPUT_DIR, f"{shot_id}.mp4")
    if os.path.exists(output_path):
        print(f"  [SKIP] {shot_id} already exists")
        return

    generator = ASSET_GENERATORS.get(asset_type, generate_footage_frame)
    num_frames = max(1, int(duration * FPS))

    writer = cv2.VideoWriter(output_path, FOURCC, FPS, (WIDTH, HEIGHT))
    if not writer.isOpened():
        print(f"  [FAIL] Could not create video writer for {shot_id}")
        return

    print(f"  [RENDER] {shot_id}: {asset_type}, {duration:.1f}s ({num_frames} frames)")

    for fi in range(num_frames):
        t = fi / FPS
        frame = generator(t, duration, shot_type, movement, palette, seed)
        frame_rgb = cv2.cvtColor(frame, cv2.COLOR_RGB2BGR)
        writer.write(frame_rgb)

        if fi % 100 == 0 and fi > 0:
            print(f"    ... {fi}/{num_frames} frames")

    writer.release()
    # Compress to H.264 with high quality
    temp_path = output_path + ".h264.mp4"
    try:
        subprocess.run([
            "ffmpeg", "-y", "-i", output_path,
            "-c:v", "libx264", "-preset", "slow", "-crf", "17",
            "-profile:v", "high", "-level:v", "4.1",
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            temp_path
        ], check=True, capture_output=True, timeout=180)
        os.replace(temp_path, output_path)
    except Exception:
        if os.path.exists(temp_path):
            os.remove(temp_path)
    # Verify
    size = os.path.getsize(output_path)
    print(f"    -> {output_path} ({size/1024:.0f} KB)")


def main():
    global OUTPUT_DIR
    if len(sys.argv) < 3:
        print("Usage: python asset_generator.py <timeline.json> <assets_dir> [correlation_id]")
        sys.exit(1)

    timeline_path = sys.argv[1]
    OUTPUT_DIR = sys.argv[2]
    correlation_id = sys.argv[3] if len(sys.argv) > 3 else "unknown"

    if not os.path.exists(timeline_path):
        print(f"Error: timeline not found: {timeline_path}")
        sys.exit(1)

    os.makedirs(OUTPUT_DIR, exist_ok=True)

    print(f"[AssetGen] Timeline: {timeline_path}")
    print(f"[AssetGen] Output:   {OUTPUT_DIR}")
    print(f"[AssetGen] Batch:    {correlation_id}")

    with open(timeline_path) as f:
        timeline = json.load(f)

    total_shots = 0
    for scene in timeline["scenes"]:
        scene_name = scene.get("name", "Unknown")
        print(f"\n{'='*60}")
        print(f"Scene: {scene_name} ({len(scene['shots'])} shots)")
        print('='*60)
        for shot in scene["shots"]:
            render_shot(shot, scene_name)
            total_shots += 1

    print(f"\n{'='*60}")
    print(f"Done! Generated {total_shots} assets in {OUTPUT_DIR}")
    print(f"{'='*60}")

    if os.listdir(OUTPUT_DIR):
        for f in sorted(os.listdir(OUTPUT_DIR))[:10]:
            sz = os.path.getsize(os.path.join(OUTPUT_DIR, f))
            print(f"  {f}: {sz/1024:.0f} KB")
        remaining = len(os.listdir(OUTPUT_DIR)) - 10
        if remaining > 0:
            print(f"  ... and {remaining} more files")


if __name__ == "__main__":
    main()
