import random
import numpy as np
from PIL import Image
from moviepy import VideoClip


W = 1920
H = 1080
FPS = 30

MOVEMENT_PRESETS = {
    "slow-zoom-in": {
        "zoom": (1.0, 1.08),
        "pan_x": (0, 0),
        "pan_y": (0, 0),
        "rotation": (0, 0),
    },
    "slow-zoom-out": {
        "zoom": (1.08, 1.0),
        "pan_x": (0, 0),
        "pan_y": (0, 0),
        "rotation": (0, 0),
    },
    "pan-left": {
        "zoom": (1.04, 1.04),
        "pan_x": (30, -30),
        "pan_y": (0, 0),
        "rotation": (0, 0),
    },
    "pan-right": {
        "zoom": (1.04, 1.04),
        "pan_x": (-30, 30),
        "pan_y": (0, 0),
        "rotation": (0, 0),
    },
    "pan-up": {
        "zoom": (1.04, 1.04),
        "pan_x": (0, 0),
        "pan_y": (30, -30),
        "rotation": (0, 0),
    },
    "pan-down": {
        "zoom": (1.04, 1.04),
        "pan_x": (0, 0),
        "pan_y": (-30, 30),
        "rotation": (0, 0),
    },
    "gentle-zoom-in": {
        "zoom": (1.0, 1.04),
        "pan_x": (0, -15),
        "pan_y": (0, 0),
        "rotation": (0, 0.3),
    },
    "push-in": {
        "zoom": (1.02, 1.12),
        "pan_x": (0, 0),
        "pan_y": (0, 0),
        "rotation": (0, 0),
    },
    "pull-out": {
        "zoom": (1.12, 1.02),
        "pan_x": (0, 0),
        "pan_y": (0, 0),
        "rotation": (0, 0),
    },
    "dutch-tilt-in": {
        "zoom": (1.0, 1.05),
        "pan_x": (0, -10),
        "pan_y": (0, 5),
        "rotation": (0, 1.5),
    },
    "dutch-tilt-out": {
        "zoom": (1.05, 1.0),
        "pan_x": (-10, 0),
        "pan_y": (5, 0),
        "rotation": (1.5, 0),
    },
}

_MOVEMENT_NAMES = list(MOVEMENT_PRESETS.keys())

_BROLL_MOVEMENTS = ["slow-zoom-in", "slow-zoom-out", "pan-left", "pan-right",
                    "gentle-zoom-in", "push-in"]
_IMAGE_MOVEMENTS = _MOVEMENT_NAMES
_STATIC_MOVEMENTS = ["slow-zoom-in", "slow-zoom-out", "pan-left", "pan-right",
                     "pan-up", "pan-down", "gentle-zoom-in"]


def apply_ken_burns(pil_image, duration, movement="slow-zoom-in"):
    img = pil_image.convert("RGB")
    w, h = img.size
    aspect = w / h
    target_aspect = W / H

    if aspect > target_aspect:
        crop_w = int(h * target_aspect)
        crop_h = h
    else:
        crop_w = w
        crop_h = int(w / target_aspect)
    cx, cy = w // 2, h // 2
    img = img.crop((cx - crop_w // 2, cy - crop_h // 2, cx + crop_w // 2, cy + crop_h // 2))
    img = img.resize((W, H), Image.LANCZOS)
    arr = np.array(img)

    params = _parse_movement(movement)

    def make_frame(t):
        progress = t / duration if duration > 0 else 0
        progress = min(max(progress, 0), 1)

        zoom_start, zoom_end = params["zoom"]
        pan_x_start, pan_x_end = params["pan_x"]
        pan_y_start, pan_y_end = params["pan_y"]
        rot_start, rot_end = params["rotation"]

        zoom = zoom_start + (zoom_end - zoom_start) * progress
        pan_x = pan_x_start + (pan_x_end - pan_x_start) * progress
        pan_y = pan_y_start + (pan_y_end - pan_y_start) * progress
        angle = rot_start + (rot_end - rot_start) * progress

        frame_w = int(W / zoom)
        frame_h = int(H / zoom)
        if frame_w < 1:
            frame_w = 1
        if frame_h < 1:
            frame_h = 1

        x_center = W // 2 + pan_x
        y_center = H // 2 + pan_y
        x1 = max(0, min(W - frame_w, int(x_center - frame_w // 2)))
        y1 = max(0, min(H - frame_h, int(y_center - frame_h // 2)))
        x2 = x1 + frame_w
        y2 = y1 + frame_h

        cropped = arr[y1:y2, x1:x2]
        pil_crop = Image.fromarray(cropped).resize((W, H), Image.LANCZOS)

        if abs(angle) > 0.5:
            pil_crop = pil_crop.rotate(angle, resample=Image.BICUBIC, expand=False)

        return np.array(pil_crop)

    return VideoClip(make_frame, duration=duration)


def _parse_movement(movement):
    if isinstance(movement, dict):
        return movement
    if movement in MOVEMENT_PRESETS:
        return MOVEMENT_PRESETS[movement]
    return MOVEMENT_PRESETS["slow-zoom-in"]


def choose_movement(scene_type, scene_index=0):
    if scene_type == "broll":
        return _BROLL_MOVEMENTS[scene_index % len(_BROLL_MOVEMENTS)]
    if scene_type in ("illustration", "infographic"):
        return _IMAGE_MOVEMENTS[scene_index % len(_IMAGE_MOVEMENTS)]
    if scene_type in ("title", "quote", "outro"):
        return _STATIC_MOVEMENTS[scene_index % len(_STATIC_MOVEMENTS)]
    return "slow-zoom-in"


def apply_color_grading(frame_array):
    f = frame_array.astype(np.float32)
    contrast = 1.08
    f = (f - 128) * contrast + 128
    warm_r, warm_g, warm_b = 1.03, 1.01, 0.94
    f[..., 0] *= warm_r
    f[..., 1] *= warm_g
    f[..., 2] *= warm_b
    h, w, _ = f.shape
    vignette_strength = 0.3
    for y in range(h):
        for x in range(w):
            dx = (x - w / 2) / (w / 2)
            dy = (y - h / 2) / (h / 2)
            d = np.sqrt(dx * dx + dy * dy) * vignette_strength
            f[y, x] *= max(0.7, 1.0 - d)
    f = np.clip(f, 0, 255).astype(np.uint8)
    return f
