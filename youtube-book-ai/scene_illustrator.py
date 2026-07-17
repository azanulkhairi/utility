import math
import random
from pathlib import Path
from PIL import Image, ImageDraw
from typing import List, Tuple, Optional, Dict

W = 1920
H = 1080
CX, CY = W // 2, H // 2

# ═══════════════════════════════════════════════════════════════════════════════
#  SEED INFRASTRUCTURE — deterministic random per scene
# ═══════════════════════════════════════════════════════════════════════════════

_SCENE_SEED: int = 0

def set_scene_seed(seed: int) -> None:
    global _SCENE_SEED
    _SCENE_SEED = seed

def get_rng() -> random.Random:
    """Return a deterministic Random instance for current scene."""
    return random.Random(_SCENE_SEED)

def seeded(obj_hash: str = "") -> random.Random:
    """Return a Random seeded by scene seed + object hash for consistency."""
    return random.Random(_SCENE_SEED + hash(obj_hash) % (2**31))

# ─── PALETTES ──────────────────────────────────────────────────────────────────

SKY_PALETTES = {
    "day": [(135, 206, 235), (173, 216, 230), (255, 255, 255)],
    "sunset": [(255, 94, 77), (255, 154, 108), (255, 215, 150)],
    "night": [(10, 10, 40), (25, 25, 70), (40, 40, 90)],
    "warm": [(255, 220, 180), (255, 200, 150), (255, 180, 120)],
    "cool": [(200, 220, 240), (180, 200, 230), (160, 180, 220)],
}
GROUND_PALETTES = {
    "grass": [(76, 175, 80), (56, 142, 60), (100, 200, 100)],
    "floor": [(200, 180, 150), (180, 160, 130), (220, 200, 170)],
    "wood": [(160, 120, 80), (140, 100, 60), (180, 140, 100)],
    "stone": [(150, 150, 160), (130, 130, 140), (170, 170, 180)],
    "sand": [(230, 210, 180), (210, 190, 160), (240, 220, 190)],
}


def _soft_color(base, t, offset=0, amp=8):
    r = max(0, min(255, base[0] + int(amp * math.sin(t * 0.8 + offset))))
    g = max(0, min(255, base[1] + int(amp * math.sin(t * 0.6 + offset + 1))))
    b = max(0, min(255, base[2] + int(amp * math.sin(t * 0.7 + offset + 2))))
    return (r, g, b)


def _lerp_color(c1, c2, t):
    return tuple(int(a + (b - a) * t) for a, b in zip(c1, c2))


def _rgba(c, a=255):
    a = int(a)
    if len(c) == 4:
        return (c[0], c[1], c[2], c[3] * a // 255)
    return (c[0], c[1], c[2], a)


# ─── GRADIENT ───────────────────────────────────────────────────────────────────

def fill_gradient_v(draw, x1, y1, x2, y2, top_color, bottom_color, alpha=255):
    h = y2 - y1
    for dy in range(h):
        t = dy / max(h - 1, 1)
        c = _lerp_color(top_color, bottom_color, t)
        draw.line([(x1, y1 + dy), (x2, y1 + dy)], fill=_rgba(c, alpha))


def fill_gradient_h(draw, x1, y1, x2, y2, left_color, right_color, alpha=255):
    w = x2 - x1
    for dx in range(w):
        t = dx / max(w - 1, 1)
        c = _lerp_color(left_color, right_color, t)
        draw.line([(x1 + dx, y1), (x1 + dx, y2)], fill=_rgba(c, alpha))


def fill_radial_gradient(draw, cx, cy, r, inner_color, outer_color, alpha=255, steps=40):
    for i in range(steps, 0, -1):
        t = i / steps
        c = _lerp_color(inner_color, outer_color, 1 - t)
        cr = r * t
        draw.ellipse(
            [(cx - cr, cy - cr), (cx + cr, cy + cr)],
            fill=_rgba(c, alpha * t),
        )


def draw_soft_shadow(draw, x, y, w, h, color=(0, 0, 0), alpha=40, spread=20):
    for i in range(spread):
        t = i / spread
        a = int(alpha * (1 - t) / spread)
        rect = [x - i, y - i, x + w + i, y + h + i]
        draw.rounded_rectangle(rect, radius=8, fill=_rgba(color, a))


# ─── CAMERA ─────────────────────────────────────────────────────────────────────

class Camera:
    def __init__(self):
        self.x = 0.0
        self.y = 0.0
        self.zoom = 1.0
        self.rot = 0.0
        self._shake_x = 0.0
        self._shake_y = 0.0
        self._shake_decay = 0.92
        self._shake_intensity = 0.0
        self.pan_vx = 0.0
        self.pan_vy = 0.0

    def shake(self, intensity=5):
        self._shake_intensity = intensity

    def update(self, t, dt=0.033):
        if self._shake_intensity > 0.1:
            self._shake_x = random.uniform(-1, 1) * self._shake_intensity
            self._shake_y = random.uniform(-1, 1) * self._shake_intensity
            self._shake_intensity *= self._shake_decay
        else:
            self._shake_x = 0
            self._shake_y = 0
            self._shake_intensity = 0
        self.x += self.pan_vx * dt
        self.y += self.pan_vy * dt

    def apply(self, x, y):
        z = self.zoom
        return (
            int((x - CX) * z + CX + self._shake_x + self.x),
            int((y - CY) * z + CY + self._shake_y + self.y),
        )

    def apply_rect(self, rect):
        x1, y1, x2, y2 = rect
        p1 = self.apply(x1, y1)
        p2 = self.apply(x2, y2)
        return (min(p1[0], p2[0]), min(p1[1], p2[1]),
                max(p1[0], p2[0]), max(p1[1], p2[1]))


_camera = Camera()


# ─── UTILITY SHAPES ─────────────────────────────────────────────────────────────

def draw_rounded_rect(draw, x, y, w, h, r, fill=None, outline=None, width=1, alpha=255):
    draw.rounded_rectangle([(x, y), (x + w, y + h)], radius=r,
                           fill=_rgba(fill, alpha) if fill else None,
                           outline=_rgba(outline, alpha) if outline else None,
                           width=width)


def draw_circle(draw, cx, cy, r, fill=None, outline=None, width=1, alpha=255):
    draw.ellipse([(cx - r, cy - r), (cx + r, cy + r)],
                 fill=_rgba(fill, alpha) if fill else None,
                 outline=_rgba(outline, alpha) if outline else None,
                 width=width)


def draw_ellipse(draw, cx, cy, rx, ry, fill=None, outline=None, width=1, alpha=255):
    draw.ellipse([(cx - rx, cy - ry), (cx + rx, cy + ry)],
                 fill=_rgba(fill, alpha) if fill else None,
                 outline=_rgba(outline, alpha) if outline else None,
                 width=width)


# ─── ENVIRONMENT / BACKGROUND ──────────────────────────────────────────────────

def draw_sky(draw, t, palette="day", alpha=255):
    colors = SKY_PALETTES.get(palette, SKY_PALETTES["day"])
    fill_gradient_v(draw, 0, 0, W, H // 2, colors[0], colors[2], alpha)


def draw_ground(draw, t, palette="grass", y_start=None, alpha=255):
    if y_start is None:
        y_start = H // 2 + 60
    colors = GROUND_PALETTES.get(palette, GROUND_PALETTES["grass"])
    fill_gradient_v(draw, 0, y_start, W, H, colors[0], colors[2], alpha)
    for i in range(3):
        ly = y_start + i * 4
        draw.line([(0, ly), (W, ly)], fill=_rgba((0, 0, 0), alpha // 8))


def draw_horizon_line(draw, y, color=(180, 190, 200), alpha=80):
    draw.line([(0, y), (W, y)], fill=_rgba(color, alpha), width=2)
    for i in range(1, 6):
        draw.line([(0, y + i), (W, y + i)], fill=_rgba(color, alpha // (i + 1)))


# ─── SUN / MOON ─────────────────────────────────────────────────────────────────

def draw_sun(draw, cx, cy, r, t, alpha=255):
    glow_r = r * 2.5
    fill_radial_gradient(draw, cx, cy, int(glow_r),
                         (255, 240, 180), (255, 200, 100, 0), alpha // 3, 20)
    draw_circle(draw, cx, cy, r, fill=(255, 220, 100, alpha))
    draw_circle(draw, cx, cy, int(r * 0.85), fill=(255, 240, 180, alpha))
    for i in range(8):
        angle = t * 0.3 + i * math.pi / 4
        lx = cx + (r + 20 + 10 * math.sin(t + i)) * math.cos(angle)
        ly = cy + (r + 20 + 10 * math.sin(t + i)) * math.sin(angle)
        lr = 3 + 2 * math.sin(t * 0.7 + i)
        draw_circle(draw, int(lx), int(ly), int(lr),
                    fill=_rgba((255, 230, 150), alpha // 2))


def draw_moon(draw, cx, cy, r, t, alpha=255):
    fill_radial_gradient(draw, cx, cy, int(r * 3),
                         (220, 220, 255, 30), (200, 200, 255, 0), alpha // 4, 15)
    draw_circle(draw, cx, cy, r, fill=_rgba((230, 230, 245), alpha))
    draw_circle(draw, cx, cy, int(r * 0.92), fill=_rgba((240, 240, 255), alpha))
    for _ in range(3):
        mx = cx + random.randint(-r // 2, r // 2)
        my = cy + random.randint(-r // 2, r // 2)
        mr = random.randint(2, r // 5)
        draw_circle(draw, mx, my, mr, fill=_rgba((210, 210, 230), alpha))


# ─── CLOUDS ─────────────────────────────────────────────────────────────────────

def draw_cloud(draw, cx, cy, scale=1.0, t=0, alpha=255, fill_color=None):
    s = scale
    drift = 30 * math.sin(t * 0.05 + cx * 0.01)
    cx += drift
    base_alpha = int(alpha * 0.9)
    if fill_color:
        c1, c2 = fill_color, tuple(min(255, v + 15) for v in fill_color)
    else:
        c1, c2 = (240, 245, 255), (255, 255, 255)
    parts = [
        (0, 0, 50), (-30, -15, 35), (30, -10, 38),
        (-15, -25, 28), (20, -20, 25), (-40, 5, 20), (40, 5, 22),
    ]
    for dx, dy, r in parts:
        draw_circle(draw, int(cx + dx * s), int(cy + dy * s), int(r * s),
                    fill=_rgba(c1, base_alpha))
    for dx, dy, r in parts:
        draw_circle(draw, int(cx + dx * s - 3), int(cy + dy * s - 2), int(r * s * 0.7),
                    fill=_rgba(c2, base_alpha // 2))


def draw_clouds(draw, t, alpha=255, count=4):
    for i in range(count):
        cx = (i * W // count + 100 + 20 * math.sin(t * 0.03 + i * 3)) % (W + 200) - 100
        cy = 60 + i * 30 + 15 * math.sin(t * 0.02 + i * 2)
        s = 0.5 + 0.3 * math.sin(t * 0.01 + i)
        draw_cloud(draw, int(cx), int(cy), s, t, alpha)


# ─── MOUNTAINS ──────────────────────────────────────────────────────────────────

def draw_mountain(draw, x1, y1, x2, y2, peak_x, peak_y, color, t=0, alpha=255, snow=True):
    pts = [(x1, y1), (peak_x, peak_y), (x2, y2)]
    draw.polygon([(x, y) for x, y in pts], fill=_rgba(color, alpha))
    shadow_color = tuple(max(0, c - 30) for c in color)
    draw.polygon(
        [(peak_x, peak_y), (x2, y2), (peak_x + (x2 - peak_x) * 0.3, y2)],
        fill=_rgba(shadow_color, alpha),
    )
    if snow:
        snow_base = peak_y + 20 + 10 * math.sin(t * 0.2 + peak_x)
        draw.polygon(
            [(peak_x - 25, snow_base + 10),
             (peak_x, peak_y - 10 * math.sin(t * 0.3 + peak_x)),
             (peak_x + 25, snow_base + 10)],
            fill=_rgba((255, 255, 255), alpha),
        )
        draw.polygon(
            [(peak_x - 10, snow_base + 5),
             (peak_x, peak_y - 5),
             (peak_x + 10, snow_base + 5)],
            fill=_rgba((255, 255, 255), alpha + 30),
        )


def draw_mountains_range(draw, t, alpha=255, color_base=(100, 130, 150)):
    peaks = [
        (int(W * 0.1), H // 2 + 80, int(W * 0.25), int(H * 0.35)),
        (int(W * 0.2), H // 2 + 60, int(W * 0.40), int(H * 0.28)),
        (int(W * 0.35), H // 2 + 80, int(W * 0.55), int(H * 0.32)),
        (int(W * 0.50), H // 2 + 70, int(W * 0.65), int(H * 0.25)),
        (int(W * 0.60), H // 2 + 85, int(W * 0.78), int(H * 0.30)),
        (int(W * 0.75), H // 2 + 75, int(W * 0.90), int(H * 0.35)),
    ]
    for i, (x1, y1, x2, y2) in enumerate(peaks):
        peak_x = (x1 + x2) // 2 + 20 * math.sin(t * 0.1 + i)
        peak_y = y2 - 10 * math.sin(t * 0.15 + i * 1.5)
        c = tuple(max(0, min(255, v + i * 8)) for v in color_base)
        draw_mountain(draw, x1, y1, x2, H // 2 + 60, int(peak_x), int(peak_y), c, t, alpha, snow=(i % 2 == 0))


# ─── TREES ──────────────────────────────────────────────────────────────────────

def draw_tree(draw, cx, base_y, scale=1.0, t=0, alpha=255):
    s = scale
    trunk_h = 80 * s
    trunk_w = 14 * s
    sway = 6 * math.sin(t * 0.4 + cx * 0.05)
    draw_rounded_rect(draw, int(cx - trunk_w // 2), int(base_y - trunk_h),
                      int(trunk_w), int(trunk_h), 3,
                      fill=_rgba((100, 70, 40), alpha))
    leaf_layers = [
        (0, -trunk_h, 55 * s, (60, 160, 60)),
        (-20 * s, -trunk_h + 15 * s, 45 * s, (50, 140, 50)),
        (20 * s + sway, -trunk_h + 10 * s, 48 * s, (70, 170, 70)),
        (-10 * s + sway // 2, -trunk_h - 10 * s, 40 * s, (80, 180, 80)),
        (15 * s, -trunk_h - 5 * s, 38 * s, (90, 190, 90)),
    ]
    for dx, dy, r, c in leaf_layers:
        draw_circle(draw, int(cx + dx), int(base_y + dy), int(r),
                    fill=_rgba(c, alpha))
    for dx, dy, r, c in leaf_layers:
        hc = tuple(min(255, v + 30) for v in c)
        draw_circle(draw, int(cx + dx - 5), int(base_y + dy - 5), int(r * 0.5),
                    fill=_rgba(hc, alpha // 3))


def draw_pine_tree(draw, cx, base_y, scale=1.0, t=0, alpha=255, trunk_color=None, leaf_color=None):
    s = scale
    trunk_h = 60 * s
    trunk_w = 10 * s
    tc = trunk_color or (80, 50, 30)
    lc = leaf_color or (60, 140, 60)
    draw_rounded_rect(draw, int(cx - trunk_w // 2), int(base_y - trunk_h),
                      int(trunk_w), int(trunk_h), 2,
                      fill=_rgba(tc, alpha))
    layers_c = [(40, 100, 40), (50, 120, 50), (60, 140, 60)]
    if leaf_color:
        layers_c = [leaf_color] * 3
    for i, c in enumerate(layers_c):
        w = (60 - i * 15) * s
        h = (50 - i * 10) * s
        y = base_y - trunk_h - i * 30 * s + 5 * math.sin(t * 0.3 + i)
        draw.polygon([
            (int(cx - w), int(y)),
            (int(cx + w), int(y)),
            (int(cx), int(y - h)),
        ], fill=_rgba(c, alpha))


def draw_trees_row(draw, base_y, t, alpha=255, count=5, scale_range=(0.6, 1.2)):
    for i in range(count):
        cx = 100 + i * (W - 200) // (count - 1)
        s = scale_range[0] + (scale_range[1] - scale_range[0]) * (0.5 + 0.5 * math.sin(i * 1.7))
        draw_tree(draw, cx, base_y, s, t, alpha)


# ─── HOUSES / BUILDINGS ────────────────────────────────────────────────────────

def draw_house(draw, cx, base_y, scale=1.0, t=0, alpha=255):
    s = scale
    w, h = 160 * s, 120 * s
    x = cx - w // 2
    y = base_y - h
    draw_rounded_rect(draw, x, y, w, h, 4, fill=_rgba((180, 150, 120), alpha))
    roof_pts = [(x - 15, y), (cx, y - 50 * s), (x + w + 15, y)]
    draw.polygon(roof_pts, fill=_rgba((160, 80, 60), alpha))
    door_w, door_h = 30 * s, 50 * s
    draw_rounded_rect(draw, int(cx - door_w // 2), int(base_y - door_h),
                      int(door_w), int(door_h), 3,
                      fill=_rgba((80, 50, 30), alpha))
    draw_circle(draw, int(cx + door_w // 2 - 5), int(base_y - door_h // 2),
                3, fill=_rgba((255, 200, 50), alpha))
    win_w, win_h = 30 * s, 25 * s
    for wx, wy in [(x + 15, y + 20), (x + w - 15 - win_w, y + 20)]:
        draw_rounded_rect(draw, wx, wy, int(win_w), int(win_h), 3,
                          fill=_rgba((255, 240, 200), alpha),
                          outline=_rgba((100, 70, 50), alpha // 2), width=2)
        draw.line([(wx + win_w // 2, wy), (wx + win_w // 2, wy + win_h)],
                  fill=_rgba((100, 70, 50), alpha // 2), width=1)
        draw.line([(wx, wy + win_h // 2), (wx + win_w, wy + win_h // 2)],
                  fill=_rgba((100, 70, 50), alpha // 2), width=1)


def draw_city_buildings(draw, base_y, t, alpha=255):
    for i in range(12):
        w = random.randint(60, 120)
        h = random.randint(80, 200)
        x = i * 160 + random.randint(-20, 20)
        y = base_y - h
        c = random.choice([(150, 160, 180), (170, 180, 200), (140, 150, 170)])
        draw_rounded_rect(draw, x, y, w, h, 2, fill=_rgba(c, alpha))
        for _ in range(random.randint(2, 6)):
            wx = x + random.randint(5, w - 15)
            wy = y + random.randint(5, h - 20)
            draw_rounded_rect(draw, wx, wy, 12, 10, 2,
                              fill=_rgba((255, 240, 180), random.randint(100, 200)), width=1)


# ─── BOOKS / BOOKSHELF ─────────────────────────────────────────────────────────

def draw_book(draw, x, y, w, h, angle=0, color=None, t=0, alpha=255):
    if color is None:
        color = random.choice([(200, 80, 80), (80, 120, 200), (60, 160, 100),
                               (200, 160, 60), (140, 80, 160)])
    draw_rounded_rect(draw, x, y, w, h, 3, fill=_rgba(color, alpha))
    spine = tuple(max(0, c - 30) for c in color)
    draw.line([(x + 4, y + 4), (x + 4, y + h - 4)],
              fill=_rgba(spine, alpha), width=3)
    page_color = (250, 250, 240)
    draw_rounded_rect(draw, int(x + w * 0.7), int(y + 2),
                      int(w * 0.25), int(h - 4), 2,
                      fill=_rgba(page_color, alpha))


def draw_bookshelf(draw, x, y, w, h, t=0, alpha=255):
    draw_rounded_rect(draw, x, y, w, h, 5,
                      fill=_rgba((120, 80, 50), alpha),
                      outline=_rgba((80, 50, 30), alpha), width=3)
    shelf_h = h // 4
    for i in range(4):
        sy = y + i * shelf_h
        draw.line([(x, sy), (x + w, sy)], fill=_rgba((80, 50, 30), alpha), width=5)
        bx = x + 10
        by = sy + 8
        bw = 15
        bh = shelf_h - 16
        for _ in range(random.randint(3, 6)):
            if bx + bw < x + w - 10:
                c = random.choice([(200, 80, 80), (80, 120, 200), (60, 160, 100), (200, 160, 60)])
                dw = bw + random.randint(-3, 8)
                draw_book(draw, int(bx), int(by), int(dw), int(bh),
                          color=c, t=t, alpha=alpha)
                bx += dw + 4


# ─── TABLE / DESK ──────────────────────────────────────────────────────────────

def draw_table(draw, cx, base_y, scale=1.0, t=0, alpha=255):
    s = scale
    tw, th = 300 * s, 20 * s
    x = cx - tw // 2
    y = base_y - th
    draw_rounded_rect(draw, int(x), int(y), int(tw), int(th), 3,
                      fill=_rgba((160, 110, 70), alpha))
    draw.line([(x, y), (x + tw, y)], fill=_rgba((180, 140, 100), alpha), width=3)
    leg_c = (120, 80, 50)
    for lx in [int(x + 20), int(x + tw - 24)]:
        draw_rounded_rect(draw, lx, int(y + th), 4, int(50 * s), 1,
                          fill=_rgba(leg_c, alpha))


def draw_desk(draw, cx, base_y, scale=1.0, t=0, alpha=255):
    s = scale
    tw, th = 400 * s, 22 * s
    x = cx - tw // 2
    y = base_y - th
    draw_rounded_rect(draw, int(x), int(y), int(tw), int(th), 4,
                      fill=_rgba((200, 170, 130), alpha))
    draw.line([(x + 10, y + th - 2), (x + tw - 10, y + th - 2)],
              fill=_rgba((160, 130, 100), alpha), width=2)
    for lx in [int(x + 30), int(x + tw - 34)]:
        draw_rounded_rect(draw, lx, int(y + th), 4, int(60 * s), 1,
                          fill=_rgba((140, 100, 60), alpha))
    # laptop on desk
    lw, lh = 100 * s, 12 * s
    lx = cx - lw // 2
    ly = y - lh + 2
    draw_rounded_rect(draw, int(lx), int(ly), int(lw), int(lh), 2,
                      fill=_rgba((80, 80, 90), alpha))
    draw_rounded_rect(draw, int(lx + 10), int(ly - 8), int(lw - 20), 8, 2,
                      fill=_rgba((150, 180, 220), alpha))
    draw.line([(lx + lw // 2, ly - 8), (lx + lw // 2, ly)],
              fill=_rgba((60, 60, 70), alpha), width=1)
    # coffee cup
    draw_rounded_rect(draw, int(lx + lw + 15), int(ly - 5), 16, 14, 3,
                      fill=_rgba((255, 255, 255), alpha),
                      outline=_rgba((180, 180, 180), alpha), width=1)
    draw.arc([lx + lw + 15 + 16 - 3, ly - 5 + 2, lx + lw + 15 + 16 + 8, ly - 5 + 12],
             0, 180, fill=_rgba((180, 180, 180), alpha), width=2)


# ─── CHAIRS ─────────────────────────────────────────────────────────────────────

def draw_chair(draw, cx, base_y, scale=1.0, t=0, alpha=255, facing_right=True):
    s = scale
    seat_w, seat_h = 50 * s, 12 * s
    x = cx - seat_w // 2
    y = base_y - seat_h
    draw_rounded_rect(draw, int(x), int(y), int(seat_w), int(seat_h), 2,
                      fill=_rgba((100, 70, 50), alpha))
    back_h = 40 * s
    back_w = 4 * s
    if facing_right:
        bx = x + seat_w - back_w
    else:
        bx = x
    draw_rounded_rect(draw, int(bx), int(y - back_h), int(back_w), int(back_h + seat_h), 1,
                      fill=_rgba((100, 70, 50), alpha))
    leg_c = (80, 50, 30)
    for lx in [int(x + 6), int(x + seat_w - 10)]:
        draw_rounded_rect(draw, lx, int(y + seat_h), 3, int(20 * s), 1,
                          fill=_rgba(leg_c, alpha))


# ─── LAPTOP / COMPUTER ─────────────────────────────────────────────────────────

def draw_laptop(draw, cx, cy, scale=1.0, t=0, alpha=255):
    s = scale
    bw, bh = 120 * s, 14 * s
    bx = cx - bw // 2
    by = cy - bh // 2
    draw_rounded_rect(draw, int(bx), int(by), int(bw), int(bh), 3,
                      fill=_rgba((70, 70, 80), alpha))
    sw, sh = int(bw - 20), int(bh * 0.6)
    draw_rounded_rect(draw, int(bx + 10), int(by - sh),
                      sw, sh, 2, fill=_rgba((160, 190, 230), alpha))
    for _ in range(3):
        px = bx + 15 + random.randint(0, sw - 10)
        py = by - sh + random.randint(0, sh - 5)
        draw_circle(draw, int(px), int(py), 1,
                    fill=_rgba((100, 140, 200), alpha // 2))


# ─── WINDOW ────────────────────────────────────────────────────────────────────

def draw_window(draw, x, y, w, h, t=0, alpha=255):
    draw_rounded_rect(draw, x, y, w, h, 5,
                      fill=_rgba((200, 220, 240), alpha),
                      outline=_rgba((100, 100, 110), alpha), width=4)
    frame_c = (120, 80, 50)
    draw.line([(x + w // 2, y), (x + w // 2, y + h)],
              fill=_rgba(frame_c, alpha), width=3)
    draw.line([(x, y + h // 2), (x + w, y + h // 2)],
              fill=_rgba(frame_c, alpha), width=3)
    curtain_c = (180, 140, 120)
    for side, sw in [(-1, w // 3), (1, w // 3)]:
        cx2 = x + w // 2 + side * (w // 2 - sw // 2)
        pts = []
        for i in range(8):
            px = cx2 + side * (sw // 2) * (i / 7)
            py = y + 5 + (h - 10) * (i / 7) + 8 * math.sin(t * 0.5 + i * 0.8)
            pts.append((px, py))
        for i in range(len(pts) - 1):
            draw.line([pts[i], pts[i + 1]], fill=_rgba(curtain_c, alpha), width=3)


# ─── PLANTS / FLOWERS ──────────────────────────────────────────────────────────

def draw_plant(draw, cx, base_y, scale=1.0, t=0, alpha=255):
    s = scale
    pot_w, pot_h = 40 * s, 35 * s
    x = cx - pot_w // 2
    y = base_y - pot_h
    draw.polygon([(x, y + pot_h), (x + pot_w, y + pot_h),
                  (int(x + pot_w * 0.85), y), (int(x + pot_w * 0.15), y)],
                 fill=_rgba((180, 100, 60), alpha))
    stem_h = 50 * s
    sway = 8 * math.sin(t * 0.5 + cx * 0.1)
    draw.line([(cx, y), (cx + sway, y - stem_h)],
              fill=_rgba((60, 140, 60), alpha), width=4)
    for i in range(3):
        lx = cx + sway + 15 * math.sin(t * 0.4 + i * 2)
        ly = y - stem_h * (0.3 + i * 0.25)
        draw.ellipse([int(lx - 8), int(ly - 5), int(lx + 8), int(ly + 5)],
                     fill=_rgba((70, 160, 70), alpha))
    flower_c = (240, 100, 120)
    for i in range(5):
        a = t * 0.5 + i * 2 * math.pi / 5
        pr = 8 * s
        px = cx + sway + pr * math.cos(a)
        py = y - stem_h + pr * math.sin(a)
        draw_circle(draw, int(px), int(py), int(pr * 0.7),
                    fill=_rgba(flower_c, alpha))
    draw_circle(draw, int(cx + sway), int(y - stem_h), int(5 * s),
                fill=_rgba((255, 220, 50), alpha))


def draw_flower(draw, cx, base_y, scale=1.0, t=0, alpha=255):
    s = scale
    stem_h = 30 * s
    sway = 5 * math.sin(t * 0.3 + cx)
    draw.line([(cx, base_y), (cx + sway, base_y - stem_h)],
              fill=_rgba((50, 130, 50), alpha), width=3)
    for i in range(6):
        a = t * 0.4 + i * math.pi / 3
        pr = 6 * s
        px = cx + sway + pr * math.cos(a)
        py = base_y - stem_h + pr * math.sin(a)
        c = _soft_color((255, 150 + i * 20, 100 + i * 30), t + i)
        draw_circle(draw, int(px), int(py), int(4 * s), fill=_rgba(c, alpha))
    draw_circle(draw, int(cx + sway), int(base_y - stem_h), int(3 * s),
                fill=_rgba((255, 220, 50), alpha))


def draw_flowers_row(draw, base_y, t, alpha=255, count=6):
    for i in range(count):
        cx = 150 + i * (W - 300) // (count - 1)
        draw_flower(draw, cx, base_y, 0.8 + 0.4 * math.sin(i * 2.3), t, alpha)


def draw_grass_blades(draw, base_y, t, alpha=255, count=20):
    for i in range(count):
        gx = random.randint(20, W - 20)
        gh = random.randint(10, 25)
        sway = 4 * math.sin(t * 0.5 + i * 1.3)
        draw.line([(gx, base_y), (gx + sway, base_y - gh)],
                  fill=_rgba((60 + i * 3, 140 + i * 2, 50), alpha), width=2)


# ─── BIRDS ──────────────────────────────────────────────────────────────────────

def draw_bird(draw, cx, cy, scale=1.0, t=0, alpha=255):
    s = scale
    wing = 8 * math.sin(t * 2 + cx) * s
    draw.line([(cx - 15 * s, cy), (cx, cy - 5 * s - wing), (cx + 15 * s, cy)],
              fill=_rgba((60, 60, 60), alpha), width=2)
    draw.line([(cx - 12 * s, cy + 2), (cx, cy + 3 * s + wing * 0.5), (cx + 12 * s, cy + 2)],
              fill=_rgba((60, 60, 60), alpha), width=2)


def draw_birds(draw, t, alpha=255, count=3):
    for i in range(count):
        cx = (300 + i * 400 + 50 * math.sin(t * 0.1 + i)) % W
        cy = 100 + i * 40 + 20 * math.sin(t * 0.15 + i * 2)
        draw_bird(draw, int(cx), int(cy), 1.0, t, alpha)


# ─── PERSON / CHARACTER ────────────────────────────────────────────────────────

def _draw_head(draw, cx, cy, r, t, alpha, skin_color, expression="neutral"):
    draw_circle(draw, cx, cy, r, fill=_rgba(skin_color, alpha))
    # hair
    hair_color = (50, 40, 35)
    draw.arc([(cx - r - 2, cy - r - 5), (cx + r + 2, cy + r * 0.6)],
             180, 360, fill=_rgba(hair_color, alpha), width=6)
    draw.arc([(cx - r - 2, cy - r - 5), (cx + r + 2, cy + r * 0.4)],
             180, 360, fill=_rgba(hair_color, alpha), width=10)
    # eyes
    eye_y = cy - int(r * 0.15)
    for side in [-1, 1]:
        ex = cx + side * int(r * 0.4)
        draw_circle(draw, ex, eye_y, int(r * 0.12),
                    fill=_rgba((255, 255, 255), alpha))
        draw_circle(draw, ex, eye_y, int(r * 0.07),
                    fill=_rgba((40, 35, 30), alpha))
        blink = abs(math.sin(t * 1.5)) < 0.08
        if blink:
            draw.line([(ex - int(r * 0.15), eye_y), (ex + int(r * 0.15), eye_y)],
                      fill=_rgba((40, 35, 30), alpha), width=2)
    # eyebrows
    brow_y = eye_y - int(r * 0.25)
    for side in [-1, 1]:
        bx = cx + side * int(r * 0.4)
        brow_amp = -2 if expression == "sad" else (2 if expression == "angry" else 0)
        draw.line([(bx - int(r * 0.2), brow_y + brow_amp),
                   (bx + int(r * 0.2), brow_y)],
                  fill=_rgba(hair_color, alpha), width=2)
    # nose
    draw.line([(cx, cy - int(r * 0.05)), (cx, cy + int(r * 0.15))],
              fill=_rgba(tuple(max(0, c - 20) for c in skin_color), alpha), width=1)
    # mouth
    if expression == "smile":
        draw.arc([(cx - int(r * 0.25), cy + int(r * 0.1)),
                  (cx + int(r * 0.25), cy + int(r * 0.35))],
                 0, 180, fill=_rgba((180, 80, 80), alpha), width=2)
    elif expression == "talk":
        draw_circle(draw, cx, cy + int(r * 0.2), int(r * 0.12),
                    fill=_rgba((80, 40, 40), alpha))
    else:
        draw.line([(cx - int(r * 0.15), cy + int(r * 0.2)),
                   (cx + int(r * 0.15), cy + int(r * 0.2))],
                  fill=_rgba((180, 80, 80), alpha), width=2)
    # ears
    for side in [-1, 1]:
        draw_circle(draw, cx + side * r, cy, int(r * 0.2),
                    fill=_rgba(skin_color, alpha))


def _draw_torso(draw, cx, cy, w, h, t, alpha, shirt_color, bob=0):
    x = cx - w // 2
    y = cy - h // 2 + bob
    draw_rounded_rect(draw, x, y, w, h, 8, fill=_rgba(shirt_color, alpha))
    # collar
    draw.line([(cx - 8, y + 2), (cx, y + 12), (cx + 8, y + 2)],
              fill=_rgba(tuple(min(255, c + 20) for c in shirt_color), alpha), width=2)
    return x, y, x + w, y + h


def _draw_arm(draw, shoulder_x, shoulder_y, hand_x, hand_y, width=8,
              color=(66, 133, 244), alpha=255):
    draw.line([(shoulder_x, shoulder_y), (hand_x, hand_y)],
              fill=_rgba(color, alpha), width=width)
    draw_circle(draw, hand_x, hand_y, width // 2, fill=_rgba((255, 210, 180), alpha))


def _draw_leg(draw, hip_x, hip_y, foot_x, foot_y, width=8,
              color=(50, 50, 80), alpha=255):
    draw.line([(hip_x, hip_y), (foot_x, foot_y)],
              fill=_rgba(color, alpha), width=width)
    draw_circle(draw, foot_x, foot_y, width // 2 + 2,
                fill=_rgba((255, 210, 180), alpha))


def draw_person(draw, cx, base_y, scale=1.0, t=0, alpha=255,
                shirt_color=(66, 133, 244), pants_color=(50, 50, 80),
                skin_color=(255, 210, 180), hair_color=(50, 40, 35),
                expression="smile", pose="standing", facing_right=True):
    s = scale
    bob = 4 * math.sin(t * 0.6)
    head_r = int(28 * s)
    head_y = int(base_y - 150 * s + bob)

    _draw_head(draw, cx, head_y, head_r, t, alpha, skin_color, expression)

    torso_w = int(50 * s)
    torso_h = int(70 * s)
    torso_y = head_y + head_r + 5
    _draw_torso(draw, cx, torso_y + torso_h // 2, torso_w, torso_h, t, alpha, shirt_color, bob)

    dir_sign = 1 if facing_right else -1
    arm_sway = 15 * math.sin(t * 0.7)

    if pose == "standing":
        _draw_arm(draw, cx - torso_w // 2, torso_y + 8,
                  cx - torso_w // 2 - 25 * s - arm_sway, torso_y + 40 * s,
                  6, shirt_color, alpha)
        _draw_arm(draw, cx + torso_w // 2, torso_y + 8,
                  cx + torso_w // 2 + 25 * s + arm_sway, torso_y + 20 * s,
                  6, shirt_color, alpha)
    elif pose == "reading":
        _draw_arm(draw, cx - torso_w // 2, torso_y + 8,
                  cx - 15 * s, torso_y + 15 * s, 6, shirt_color, alpha)
        _draw_arm(draw, cx + torso_w // 2, torso_y + 8,
                  cx + 15 * s, torso_y + 15 * s, 6, shirt_color, alpha)
    elif pose == "pointing":
        _draw_arm(draw, cx - torso_w // 2, torso_y + 8,
                  cx - torso_w // 2 - 20 * s, torso_y + 30 * s, 6, shirt_color, alpha)
        _draw_arm(draw, cx + torso_w // 2, torso_y + 8,
                  cx + torso_w // 2 + 40 * s + arm_sway * 2, torso_y + 10 * s, 6, shirt_color, alpha)
    elif pose == "thinking":
        _draw_arm(draw, cx - torso_w // 2, torso_y + 8,
                  cx - 10 * s, torso_y + 15 * s, 6, shirt_color, alpha)
        _draw_arm(draw, cx + torso_w // 2, torso_y + 8,
                  cx + torso_w // 2 + 20 * s, head_y + 5, 6, shirt_color, alpha)

    leg_sway = 10 * math.sin(t * 0.6)
    hip_y = torso_y + torso_h
    _draw_leg(draw, cx - 12 * s, hip_y,
              cx - 20 * s - leg_sway, hip_y + 40 * s, 7, pants_color, alpha)
    _draw_leg(draw, cx + 12 * s, hip_y,
              cx + 20 * s + leg_sway, hip_y + 40 * s, 7, pants_color, alpha)


def draw_man(draw, cx, base_y, scale=1.0, t=0, alpha=255, pose="standing"):
    draw_person(draw, cx, base_y, scale, t, alpha,
                shirt_color=(66, 133, 244), pants_color=(50, 50, 80),
                hair_color=(40, 35, 30), pose=pose)


def draw_woman(draw, cx, base_y, scale=1.0, t=0, alpha=255, pose="standing"):
    draw_person(draw, cx, base_y, scale, t, alpha,
                shirt_color=(220, 100, 120), pants_color=(80, 50, 70),
                hair_color=(80, 40, 20), pose=pose)


def draw_child(draw, cx, base_y, scale=0.7, t=0, alpha=255, pose="standing"):
    draw_person(draw, cx, base_y, scale, t, alpha,
                shirt_color=(100, 200, 180), pants_color=(60, 80, 120),
                hair_color=(60, 50, 40), pose=pose)


# ─── TEACHER / STUDENT ─────────────────────────────────────────────────────────

def draw_teacher(draw, cx, base_y, scale=1.0, t=0, alpha=255):
    draw_man(draw, cx, base_y, scale, t, alpha, pose="pointing")
    # pointer stick
    s = scale
    stick_x = cx + 50 * s + 15 * math.sin(t * 0.7) * s
    stick_y = base_y - 170 * s + 4 * math.sin(t * 0.6)
    draw.line([(cx + 40 * s, base_y - 130 * s),
               (stick_x, stick_y)],
              fill=_rgba((60, 60, 60), alpha), width=3)


def draw_student(draw, cx, base_y, scale=1.0, t=0, alpha=255):
    draw_child(draw, cx, base_y, scale * 0.9, t, alpha, pose="reading")
    # book in hand
    s = scale * 0.9
    draw_book(draw, int(cx - 10 * s), int(base_y - 155 * s),
              int(25 * s), int(18 * s), color=(80, 120, 200), t=t, alpha=alpha)


# ─── BRAIN ──────────────────────────────────────────────────────────────────────

def draw_brain(draw, cx, cy, scale=1.0, t=0, alpha=255):
    s = scale
    r = 50 * s
    left_r = r + 5 * math.sin(t * 0.3)
    right_r = r + 5 * math.cos(t * 0.3 + 1)
    draw_circle(draw, int(cx - r * 0.4), cy, int(left_r * 0.7),
                fill=_rgba((200, 160, 220), alpha))
    draw_circle(draw, int(cx + r * 0.4), cy, int(right_r * 0.7),
                fill=_rgba((180, 140, 200), alpha))
    draw_circle(draw, cx, cy - int(r * 0.2), int(r * 0.5),
                fill=_rgba((210, 170, 230), alpha))
    # folds
    for i in range(6):
        fx = cx - r * 0.6 + r * 0.2 * i + 3 * math.sin(t * 0.4 + i)
        fy = cy - r * 0.4 + 15 * math.sin(t * 0.3 + i * 1.5)
        draw.line([(int(fx - 8), int(fy)), (int(fx + 8), int(fy + 10))],
                  fill=_rgba((160, 120, 180), alpha // 2), width=2)
    # neural sparks
    for i in range(5):
        nx = cx + int((r + 15) * math.cos(t * 0.5 + i * 1.3))
        ny = cy + int((r * 0.6 + 10) * math.sin(t * 0.5 + i * 1.3))
        draw_circle(draw, nx, ny, 3, fill=_rgba((255, 220, 100), alpha))


# ─── LIGHTBULB ──────────────────────────────────────────────────────────────────

def draw_lightbulb(draw, cx, cy, scale=1.0, t=0, alpha=255):
    s = scale
    r = 30 * s
    glow_r = r + 25 + 10 * math.sin(t * 0.5)
    fill_radial_gradient(draw, cx, cy, int(glow_r),
                         (255, 240, 180, 100), (255, 220, 100, 0), alpha // 3, 15)
    draw_ellipse(draw, cx, cy - int(5 * s), int(r), int(r * 1.1),
                 fill=_rgba((255, 220, 100), alpha))
    draw_ellipse(draw, cx, cy - int(5 * s), int(r * 0.8), int(r * 0.9),
                 fill=_rgba((255, 240, 180), alpha))
    base_w = 10 * s
    base_h = 15 * s
    draw_rounded_rect(draw, int(cx - base_w // 2), int(cy + r * 0.9),
                      int(base_w), int(base_h), 2,
                      fill=_rgba((150, 150, 150), alpha))
    for i in range(6):
        a = t * 0.4 + i * math.pi / 3
        lr = r + 15 + 10 * math.sin(t * 0.7 + i)
        lx = cx + lr * math.cos(a)
        ly = (cy - 5 * s) + lr * math.sin(a)
        draw.line([(cx + r * 0.6 * math.cos(a), (cy - 5 * s) + r * 0.6 * math.sin(a)),
                   (int(lx), int(ly))],
                  fill=_rgba((255, 220, 100), alpha // 2), width=2)


# ─── TARGET ─────────────────────────────────────────────────────────────────────

def draw_target(draw, cx, cy, scale=1.0, t=0, alpha=255):
    s = scale
    rings = [(200, 200, 200), (255, 100, 100), (255, 255, 255),
             (255, 50, 50), (255, 200, 50)]
    for i, c in enumerate(rings):
        r = (50 - i * 8) * s + 4 * math.sin(t * 0.3 + i)
        draw_circle(draw, cx, cy, int(r), fill=_rgba(c, alpha - i * 20),
                    outline=_rgba((100, 100, 100), alpha // 2), width=1)
    draw_circle(draw, cx, cy, int(6 * s), fill=_rgba((255, 50, 50), alpha))
    for i in range(4):
        a = t * 0.5 + i * math.pi / 2
        ax = cx + int((55 * s + 15) * math.cos(a))
        ay = cy + int((55 * s + 15) * math.sin(a))
        draw.line([(cx, cy), (ax, ay)],
                  fill=_rgba((255, 200, 50), alpha // 2), width=2)


# ─── CLOCK ──────────────────────────────────────────────────────────────────────

def draw_clock(draw, cx, cy, scale=1.0, t=0, alpha=255):
    s = scale
    r = 60 * s
    draw_circle(draw, cx, cy, r, fill=_rgba((50, 50, 70), alpha),
                outline=_rgba((130, 130, 150), alpha), width=3)
    for i in range(12):
        a = i * math.pi / 6 - math.pi / 2
        or2 = r - 6
        ir = r - 14 if i % 3 == 0 else r - 11
        draw.line([(int(cx + ir * math.cos(a)), int(cy + ir * math.sin(a))),
                   (int(cx + or2 * math.cos(a)), int(cy + or2 * math.sin(a)))],
                  fill=_rgba((200, 200, 220), alpha), width=3 if i % 3 == 0 else 2)
    hour_a = t * 0.08 - math.pi / 2
    min_a = t * 0.5 - math.pi / 2
    sec_a = t * 2 - math.pi / 2
    draw.line([(cx, cy), (int(cx + 25 * s * math.cos(hour_a)), int(cy + 25 * s * math.sin(hour_a)))],
              fill=_rgba((255, 255, 255), alpha), width=5)
    draw.line([(cx, cy), (int(cx + 40 * s * math.cos(min_a)), int(cy + 40 * s * math.sin(min_a)))],
              fill=_rgba((200, 200, 255), alpha), width=3)
    draw.line([(cx, cy), (int(cx + 45 * s * math.cos(sec_a)), int(cy + 45 * s * math.sin(sec_a)))],
              fill=_rgba((255, 100, 100), alpha), width=1)
    draw_circle(draw, cx, cy, 4, fill=_rgba((255, 100, 100), alpha))


# ─── MONEY / COINS ─────────────────────────────────────────────────────────────

def draw_coin(draw, cx, cy, r, t=0, alpha=255):
    draw_circle(draw, cx, cy, r, fill=_rgba((255, 215, 0), alpha),
                outline=_rgba((200, 160, 0), alpha), width=2)
    draw_circle(draw, cx - 2, cy - 2, int(r * 0.8),
                fill=_rgba((255, 230, 50), alpha // 2))
    draw_circle(draw, cx, cy, int(r * 0.4), fill=_rgba((200, 160, 0), alpha))
    if r > 12:
        draw.text((cx - 4, cy - 5), "$", fill=_rgba((200, 160, 0), alpha))


def draw_money_stack(draw, cx, cy, count=5, t=0, alpha=255):
    for i in range(count):
        dx = (i - count // 2) * 6 + 3 * math.sin(t * 0.3 + i)
        dy = (i - count // 2) * 3 + 3 * math.cos(t * 0.2 + i)
        draw_rounded_rect(draw, int(cx - 30 + dx), int(cy - 20 + dy),
                          60, 40, 3,
                          fill=_rgba((100 + i * 20, 180 + i * 10, 80), alpha),
                          outline=_rgba((60, 120, 50), alpha // 2), width=1)


def draw_wallet(draw, cx, cy, scale=1.0, t=0, alpha=255):
    s = scale
    w, h = int(50 * s), int(35 * s)
    x = cx - w // 2
    y = cy - h // 2
    draw_rounded_rect(draw, x, y, w, h, 4,
                      fill=_rgba((150, 100, 60), alpha),
                      outline=_rgba((120, 80, 40), alpha), width=2)
    draw.arc([(x + w - 10, y + 2), (x + w + 5, y + h - 2)],
             -90, 90, fill=_rgba((120, 80, 40), alpha), width=3)
    for _ in range(2):
        bx = x + 8 + random.randint(0, 10)
        by = y + 8 + random.randint(0, h - 20)
        draw_rounded_rect(draw, bx, by, 20, 8, 2,
                          fill=_rgba((200, 215, 0), alpha // 2))


# ─── HEART ──────────────────────────────────────────────────────────────────────

def draw_heart(draw, cx, cy, scale=1.0, t=0, alpha=255):
    s = scale
    pulse = 1 + 0.04 * math.sin(t * 1.5)
    r = 30 * s * pulse
    points = []
    for a in range(0, 360, 3):
        rad = math.radians(a)
        x = cx + r * (16 * math.sin(rad) ** 3)
        y = cy - r * (13 * math.cos(rad) - 5 * math.cos(2 * rad) - 2 * math.cos(3 * rad) - math.cos(4 * rad))
        points.append((int(x), int(y)))
    if points:
        draw.polygon(points, fill=_rgba((230, 80, 100), alpha))
    glow_c = (255, 100, 120, alpha // 4)
    for i in range(3):
        gr = r + 8 + i * 6
        gp = []
        for a in range(0, 360, 5):
            rad = math.radians(a)
            x = cx + gr * (16 * math.sin(rad) ** 3)
            y = cy - gr * (13 * math.cos(rad) - 5 * math.cos(2 * rad) - 2 * math.cos(3 * rad) - math.cos(4 * rad))
            gp.append((int(x), int(y)))
        if gp:
            draw.polygon(gp,
                         fill=_rgba((255, 120, 140), alpha // (6 + i * 3)))


# ─── STAR ───────────────────────────────────────────────────────────────────────

def draw_star(draw, cx, cy, r, t=0, alpha=255, points=5):
    pts = []
    for i in range(points * 2):
        a = -math.pi / 2 + i * math.pi / points + t * 0.2
        radius = r if i % 2 == 0 else r * 0.4
        pts.append((cx + radius * math.cos(a), cy + radius * math.sin(a)))
    draw.polygon([(int(x), int(y)) for x, y in pts],
                 fill=_rgba((255, 215, 0), alpha),
                 outline=_rgba((200, 170, 0), alpha), width=1)
    draw_circle(draw, cx, cy, int(r * 0.2), fill=_rgba((255, 240, 150), alpha))


# ─── CALENDAR ───────────────────────────────────────────────────────────────────

def draw_calendar(draw, cx, cy, scale=1.0, t=0, alpha=255):
    s = scale
    w, h = int(60 * s), int(50 * s)
    x = cx - w // 2
    y = cy - h // 2
    draw_rounded_rect(draw, x, y, w, h, 4,
                      fill=_rgba((255, 255, 255), alpha),
                      outline=_rgba((180, 180, 180), alpha), width=2)
    draw_rounded_rect(draw, x, y, w, int(14 * s), 4,
                      fill=_rgba((220, 80, 80), alpha))
    for _ in range(2):
        rx = x + 6 + random.randint(0, w - 16)
        draw.line([(rx, y + int(14 * s) + 4), (rx + 8, y + int(14 * s) + 4)],
                  fill=_rgba((200, 200, 200), alpha), width=1)
        draw.line([(rx, y + int(14 * s) + 10), (rx + 12, y + int(14 * s) + 10)],
                  fill=_rgba((200, 200, 200), alpha), width=1)
        draw.line([(rx, y + int(14 * s) + 16), (rx + 6, y + int(14 * s) + 16)],
                  fill=_rgba((200, 200, 200), alpha), width=1)


# ─── DECORATIVE PARTICLES / EFFECTS ────────────────────────────────────────────

def draw_sparkles(draw, t, area=(0, 0, W, H), alpha=255, count=15):
    for i in range(count):
        sx = random.randint(area[0], area[2])
        sy = random.randint(area[1], area[3])
        sr = 1 + 2 * math.sin(t * 0.5 + i * 2.3)
        sa = int(alpha * (0.3 + 0.7 * abs(math.sin(t * 0.7 + i))))
        c = random.choice([(255, 220, 100), (255, 200, 150), (200, 220, 255)])
        draw_circle(draw, sx, sy, int(sr), fill=_rgba(c, sa))


def draw_leaves_falling(draw, t, alpha=255, count=8):
    for i in range(count):
        lx = (50 + i * 200 + 100 * math.sin(t * 0.1 + i)) % (W + 40) - 20
        ly = (t * 30 + i * 60) % (H + 40) - 20
        lr = 4 + 3 * math.sin(t + i * 1.7)
        lc = (60 + i * 10, 140 + i * 5, 50)
        draw_circle(draw, int(lx), int(ly), int(lr),
                    fill=_rgba(lc, alpha // 2))


def draw_light_rays(draw, cx, cy, t, alpha=255, count=8):
    for i in range(count):
        a = t * 0.2 + i * math.pi / count
        r1, r2 = 100, 400
        draw.line([
            (int(cx + r1 * math.cos(a)), int(cy + r1 * math.sin(a))),
            (int(cx + r2 * math.cos(a)), int(cy + r2 * math.sin(a))),
        ], fill=_rgba((255, 240, 200), alpha // 4), width=8)


# ─── FULL SCENE COMPOSERS ──────────────────────────────────────────────────────

def compose_study_scene(draw, t, alpha=255):
    draw_sky(draw, t, "day", alpha)
    draw_ground(draw, t, "floor", H // 2 + 80, alpha)
    draw_window(draw, W - 300, 80, 220, 300, t, alpha)
    draw_bookshelf(draw, 40, 200, 250, 600, t, alpha)
    draw_desk(draw, CX + 100, H - 80, 1.2, t, alpha)
    draw_chair(draw, CX + 100, H - 80, 1.2, t, alpha, facing_right=False)
    draw_laptop(draw, CX + 100, H - 200, 1.0, t, alpha)
    draw_plant(draw, 1800, H - 80, 1.0, t, alpha)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 8)
    draw_person(draw, CX + 100, H - 80, 0.9, t, alpha,
                shirt_color=(66, 133, 244), pose="reading")


def compose_nature_scene(draw, t, alpha=255):
    rng = seeded("nature")
    sky_type = rng.choice(["sunset", "day", "warm", "cool"])
    draw_sky(draw, t, sky_type, alpha)
    draw_mountains_range(draw, t, alpha)
    draw_ground(draw, t, "grass", H // 2 + 100, alpha)
    sun_x = rng.randint(100, W - 100)
    sun_y = rng.randint(100, 300)
    draw_sun(draw, sun_x, sun_y, rng.randint(40, 60), t, alpha)
    draw_clouds(draw, t, alpha, rng.randint(2, 5))
    draw_birds(draw, t, alpha, rng.randint(2, 5))
    num_trees = rng.randint(3, 6)
    draw_trees_row(draw, H // 2 + 100, t, alpha, num_trees, (0.7, 1.4))
    draw_flowers_row(draw, H - 30, t, alpha, rng.randint(4, 10))
    draw_grass_blades(draw, H - 30 + rng.randint(-20, 0), t, alpha, rng.randint(15, 35))
    if rng.random() > 0.5:
        draw_leaves_falling(draw, t, alpha, rng.randint(3, 10))


def compose_growth_scene(draw, t, alpha=255):
    draw_sky(draw, t, "day", alpha)
    draw_ground(draw, t, "grass", H // 2 + 60, alpha)
    draw_sun(draw, int(W * 0.2), int(H * 0.2), 45, t, alpha)
    draw_clouds(draw, t, alpha, 3)
    draw_mountains_range(draw, t, alpha, (80, 120, 130))
    draw_tree(draw, 300, H // 2 + 60, 0.7, t, alpha)
    draw_tree(draw, 1600, H // 2 + 60, 0.9, t, alpha)
    draw_plant(draw, CX, H - 40, 1.5, t, alpha)
    draw_flowers_row(draw, H - 30, t, alpha, 4)
    for i in range(3):
        draw_flower(draw, 500 + i * 400, H - 40, 1.2, t, alpha)
    draw_light_rays(draw, int(W * 0.2), int(H * 0.2), t, alpha, 6)
    draw_sparkles(draw, t, (CX - 200, 0, CX + 200, H), alpha)


def compose_people_scene(draw, t, alpha=255):
    draw_sky(draw, t, "warm", alpha)
    draw_ground(draw, t, "sand", H // 2 + 100, alpha)
    draw_sun(draw, int(W * 0.85), int(H * 0.2), 50, t, alpha)
    draw_clouds(draw, t, alpha, 3)
    draw_mountains_range(draw, t, alpha, (130, 120, 100))
    draw_tree(draw, 200, H // 2 + 100, 1.2, t, alpha)
    draw_tree(draw, 1700, H // 2 + 100, 1.0, t, alpha)
    draw_man(draw, 500, H - 40, 1.0, t, alpha, pose="standing")
    draw_woman(draw, 800, H - 40, 1.0, t, alpha, pose="pointing")
    draw_child(draw, 1100, H - 40, 0.9, t, alpha, pose="reading")
    draw_person(draw, 1400, H - 40, 0.9, t, alpha, shirt_color=(100, 180, 200), pose="thinking")
    draw_flowers_row(draw, H - 30, t, alpha, 5)
    draw_grass_blades(draw, H - 30, t, alpha, 15)
    draw_birds(draw, t, alpha, 4)
    draw_sparkles(draw, t, (W // 2 - 100, 0, W // 2 + 100, H), alpha)


def compose_success_scene(draw, t, alpha=255):
    draw_sky(draw, t, "sunset", alpha)
    draw_ground(draw, t, "stone", H // 2 + 80, alpha)
    draw_sun(draw, int(W * 0.5), int(H * 0.3), 60, t, alpha)
    draw_clouds(draw, t, alpha, 5)
    draw_target(draw, CX, H // 2 - 40, 1.5, t, alpha)
    draw_star(draw, W - 150, 120, 35, t, alpha)
    draw_star(draw, 150, 80, 25, t + 1, alpha)
    draw_star(draw, CX, 100, 20, t + 2, alpha)
    draw_person(draw, 400, H - 40, 1.0, t, alpha, shirt_color=(66, 133, 244), pose="pointing")
    draw_person(draw, 1500, H - 40, 1.0, t, alpha, shirt_color=(220, 100, 120), pose="standing")
    draw_money_stack(draw, CX, H // 2 + 100, 5, t, alpha)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 20)


def compose_brain_scene(draw, t, alpha=255):
    draw_sky(draw, t, "cool", alpha)
    draw_ground(draw, t, "floor", H // 2 + 100, alpha)
    draw_bookshelf(draw, 40, 100, 300, 700, t, alpha)
    draw_brain(draw, CX, H // 2 - 40, 1.5, t, alpha)
    draw_lightbulb(draw, W - 200, 150, 1.2, t, alpha)
    draw_clock(draw, W - 200, 400, 0.8, t, alpha)
    draw_calendar(draw, 200, 150, 1.0, t, alpha)
    draw_laptop(draw, CX, H - 150, 1.0, t, alpha)
    draw_person(draw, CX, H - 40, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="thinking")
    draw_sparkles(draw, t, (CX - 200, 0, CX + 200, H), alpha, 12)


def compose_routine_scene(draw, t, alpha=255):
    draw_sky(draw, t, "warm", alpha)
    draw_ground(draw, t, "floor", H // 2 + 80, alpha)
    draw_clock(draw, CX - 200, H // 2 - 40, 1.2, t, alpha)
    draw_calendar(draw, CX + 200, H // 2 - 40, 1.2, t, alpha)
    draw_window(draw, W - 350, 60, 250, 350, t, alpha)
    draw_desk(draw, CX - 200, H - 80, 1.0, t, alpha)
    draw_chair(draw, CX - 200, H - 80, 1.0, t, alpha, facing_right=True)
    draw_book(draw, CX - 210, H - 180, 30, 22, color=(200, 80, 80), t=t, alpha=alpha)
    draw_book(draw, CX - 180, H - 180, 25, 22, color=(80, 120, 200), t=t, alpha=alpha)
    draw_plant(draw, 100, H - 80, 1.0, t, alpha)
    draw_person(draw, CX - 200, H - 80, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="reading")
    draw_light_rays(draw, CX - 200, H // 2 - 40, t, alpha, 6)


def compose_light_scene(draw, t, alpha=255):
    draw_sky(draw, t, "night", alpha)
    draw_ground(draw, t, "stone", H // 2 + 80, alpha)
    draw_moon(draw, int(W * 0.85), int(H * 0.15), 35, t, alpha)
    draw_city_buildings(draw, H // 2 + 80, t, alpha)
    draw_lightbulb(draw, CX, H // 2 - 60, 2.0, t, alpha)
    draw_light_rays(draw, CX, H // 2 - 60, t, alpha, 12)
    draw_desk(draw, CX, H - 80, 1.0, t, alpha)
    draw_book(draw, CX - 60, H - 175, 40, 28, color=(200, 80, 80), t=t, alpha=alpha)
    draw_book(draw, CX - 15, H - 175, 35, 28, color=(80, 120, 200), t=t, alpha=alpha)
    draw_person(draw, CX, H - 80, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="reading")
    draw_sparkles(draw, t, (CX - 150, 0, CX + 150, H), alpha, 20)


def compose_money_scene(draw, t, alpha=255):
    draw_sky(draw, t, "warm", alpha)
    draw_ground(draw, t, "floor", H // 2 + 100, alpha)
    draw_money_stack(draw, CX - 200, H // 2 - 30, 7, t, alpha)
    draw_wallet(draw, CX + 200, H // 2 - 30, 1.5, t, alpha)
    draw_target(draw, CX, H // 2 - 150, 0.8, t, alpha)
    draw_coin(draw, CX, H // 2 + 80, 25, t, alpha)
    for i in range(4):
        a = t * 0.3 + i * math.pi / 2
        draw_coin(draw,
                  int(CX + 100 * math.cos(a)),
                  int(H // 2 - 30 + 50 * math.sin(a)),
                  15, t + i, alpha)
    draw_person(draw, 300, H - 40, 1.0, t, alpha, shirt_color=(66, 133, 244), pose="pointing")
    draw_person(draw, 1600, H - 40, 1.0, t, alpha, shirt_color=(220, 100, 120), pose="standing")
    draw_chart_bars(draw, CX + 300, H - 150, t, alpha)


def draw_chart_bars(draw, cx, base_y, t, alpha=255):
    for i in range(4):
        bw = 30
        bh = 30 + 50 * abs(math.sin(t * 0.3 + i * 1.5))
        bx = cx - 60 + i * 40
        by = base_y - bh
        c = _soft_color((76 + i * 40, 175 - i * 20, 80), t + i)
        draw_rounded_rect(draw, bx, int(by), bw, int(bh), 3,
                          fill=_rgba(c, alpha))
        draw.line([(bx + bw // 2, int(by - 10)), (bx + bw // 2, int(by - 20))],
                  fill=_rgba((200, 200, 200), alpha // 2), width=1)


def compose_heart_scene(draw, t, alpha=255):
    draw_sky(draw, t, "sunset", alpha)
    draw_ground(draw, t, "sand", H // 2 + 100, alpha)
    draw_sun(draw, int(W * 0.2), int(H * 0.2), 50, t, alpha)
    draw_clouds(draw, t, alpha, 4)
    draw_tree(draw, 200, H // 2 + 100, 1.0, t, alpha)
    draw_tree(draw, 1700, H // 2 + 100, 1.0, t, alpha)
    draw_heart(draw, CX, H // 2 - 40, 2.0, t, alpha)
    draw_flower(draw, 500, H - 30, 1.0, t, alpha)
    draw_flower(draw, 700, H - 30, 1.2, t + 0.5, alpha)
    draw_flower(draw, 1200, H - 30, 1.0, t + 1, alpha)
    draw_flower(draw, 1400, H - 30, 1.3, t + 1.5, alpha)
    draw_person(draw, 600, H - 40, 1.0, t, alpha, shirt_color=(220, 100, 120), expression="smile")
    draw_person(draw, 1300, H - 40, 1.0, t, alpha, shirt_color=(66, 133, 244), expression="smile")
    draw_birds(draw, t, alpha, 3)
    draw_sparkles(draw, t, (CX - 200, 0, CX + 200, H), alpha, 15)
    for _ in range(5):
        hx = random.randint(200, W - 200)
        hy = random.randint(50, H - 200)
        draw_heart(draw, hx, hy, 0.3 + 0.2 * math.sin(t + hx), t, alpha // 2)


def compose_office_scene(draw, t, alpha=255):
    rng = seeded("office")
    desk_x = rng.randint(600, 1200)
    desk_y = H - rng.randint(60, 100)
    person_pose = rng.choice(["working", "reading", "writing", "thinking"])
    second_pose = rng.choice(["standing", "pointing", "walking", "talking"])
    shirt_color1 = (rng.randint(40, 80) * 3, rng.randint(40, 80) * 3, rng.randint(40, 80) * 3)
    shirt_color2 = (rng.randint(40, 80) * 3, rng.randint(40, 80) * 3, rng.randint(40, 80) * 3)
    draw_sky(draw, t, rng.choice(["day", "cool", "warm"]), alpha)
    draw_ground(draw, t, "floor", H // 2 + 100, alpha)
    win_w = rng.randint(180, 260)
    win_h = rng.randint(300, 400)
    draw_window(draw, W - rng.randint(250, 350), rng.randint(40, 80), win_w, win_h, t, alpha)
    draw_desk(draw, desk_x, desk_y, rng.uniform(1.0, 1.4), t, alpha)
    draw_chair(draw, desk_x, desk_y, rng.uniform(1.0, 1.4), t, alpha, facing_right=rng.choice([True, False]))
    draw_laptop(draw, desk_x, desk_y - 120, rng.uniform(0.8, 1.2), t, alpha)
    if rng.random() > 0.3:
        cup_x = desk_x + rng.randint(40, 100)
        draw_ellipse(draw, cup_x, desk_y - 140, 10, 12, fill=_rgba((rng.randint(60, 100), rng.randint(40, 70), rng.randint(20, 40)), alpha))
    if rng.random() > 0.5:
        draw_plant(draw, rng.randint(50, 200), H - rng.randint(60, 100), rng.uniform(0.8, 1.4), t, alpha)
    if rng.random() > 0.4:
        shelf_h = rng.randint(400, 700)
        draw_bookshelf(draw, rng.randint(20, 80), rng.randint(80, 150), rng.randint(180, 260), shelf_h, t, alpha)
    if rng.random() > 0.6:
        draw_calendar(draw, W - rng.randint(180, 250), rng.randint(400, 500), rng.uniform(0.8, 1.2), t, alpha)
    if rng.random() > 0.5:
        draw_clock(draw, desk_x + rng.randint(300, 600), rng.randint(100, 200), rng.uniform(0.5, 0.8), t, alpha)
    draw_person(draw, desk_x, desk_y, rng.uniform(0.8, 1.0), t, alpha, shirt_color=shirt_color1, pose=person_pose)
    second_x = rng.randint(1200, 1600)
    draw_man(draw, second_x, H - rng.randint(60, 100), rng.uniform(0.8, 1.0), t, alpha, pose=second_pose)
    if rng.random() > 0.5:
        draw_sparkles(draw, t, (desk_x - 100, 0, desk_x + 100, H), alpha)


def compose_cafe_scene(draw, t, alpha=255):
    rng = seeded("cafe")
    table_x = rng.randint(700, 1200)
    table_y = H - rng.randint(60, 100)
    person1 = rng.choice(["reading", "thinking", "writing", "drinking_coffee", "using_laptop"])
    person2 = rng.choice(["talking", "pointing", "standing", "looking_outside"])
    c1 = (rng.randint(40, 80) * 3, rng.randint(40, 80) * 3, rng.randint(40, 80) * 3)
    c2 = (rng.randint(40, 80) * 3, rng.randint(40, 80) * 3, rng.randint(40, 80) * 3)
    draw_sky(draw, t, rng.choice(["warm", "day", "cool"]), alpha)
    draw_ground(draw, t, "floor", H // 2 + rng.randint(60, 100), alpha)
    draw_window(draw, rng.randint(50, 150), rng.randint(40, 80), rng.randint(200, 280), rng.randint(300, 400), t, alpha)
    draw_table(draw, table_x, table_y, rng.uniform(1.2, 1.8), t, alpha)
    draw_chair(draw, table_x - rng.randint(80, 120), table_y, rng.uniform(0.8, 1.2), t, alpha, facing_right=True)
    draw_chair(draw, table_x + rng.randint(80, 120), table_y, rng.uniform(0.8, 1.2), t, alpha, facing_right=False)
    if rng.random() > 0.3:
        book_w = rng.randint(30, 50)
        book_h = rng.randint(20, 30)
        draw_book(draw, table_x - rng.randint(40, 70), table_y - rng.randint(90, 110), book_w, book_h, color=(rng.randint(100, 220), rng.randint(40, 150), rng.randint(40, 150)), t=t, alpha=alpha)
    if rng.random() > 0.5:
        book_w2 = rng.randint(25, 40)
        book_h2 = rng.randint(20, 30)
        draw_book(draw, table_x - rng.randint(0, 30), table_y - rng.randint(90, 110), book_w2, book_h2, color=(rng.randint(40, 150), rng.randint(60, 180), rng.randint(100, 220)), t=t, alpha=alpha)
    if rng.random() > 0.4:
        draw_laptop(draw, table_x, table_y - rng.randint(100, 120), rng.uniform(0.7, 1.0), t, alpha)
    if rng.random() > 0.4:
        draw_plant(draw, W - rng.randint(60, 150), H - rng.randint(60, 100), rng.uniform(0.8, 1.4), t, alpha)
    draw_person(draw, table_x - rng.randint(80, 120), table_y, rng.uniform(0.8, 1.0), t, alpha, shirt_color=c1, pose=person1)
    draw_person(draw, table_x + rng.randint(80, 120), table_y, rng.uniform(0.8, 1.0), t, alpha, shirt_color=c2, pose=person2)
    draw_flowers_row(draw, H - rng.randint(10, 30), t, alpha, rng.randint(2, 5))
    if rng.random() > 0.5:
        draw_sparkles(draw, t, (table_x - 150, 0, table_x + 150, H), alpha, rng.randint(5, 12))


def compose_library_scene(draw, t, alpha=255):
    rng = seeded("library")
    desk_x = rng.randint(500, 1200)
    desk_y = H - rng.randint(60, 100)
    person1_pose = rng.choice(["reading", "studying", "thinking", "writing"])
    person2_pose = rng.choice(["reading", "standing", "walking"])
    sky_t = rng.choice(["day", "warm", "cool"])
    draw_sky(draw, t, sky_t, alpha)
    draw_ground(draw, t, "floor", H // 2 + rng.randint(80, 120), alpha)
    # Bookshelves with random positions
    shelf_positions = rng.sample(range(50, 1400, 50), rng.randint(2, 4))
    for sx in shelf_positions:
        sw = rng.randint(250, 350)
        sh = rng.randint(500, 750)
        draw_bookshelf(draw, sx, rng.randint(60, 120), sw, sh, t, alpha)
    # Window
    if rng.random() > 0.3:
        draw_window(draw, W - rng.randint(250, 350), rng.randint(40, 80), rng.randint(200, 260), rng.randint(350, 450), t, alpha)
    # Desk and chair
    draw_desk(draw, desk_x, desk_y, rng.uniform(0.8, 1.3), t, alpha)
    draw_chair(draw, desk_x, desk_y, rng.uniform(0.8, 1.3), t, alpha, facing_right=rng.choice([True, False]))
    if rng.random() > 0.4:
        draw_laptop(draw, desk_x, desk_y - rng.randint(110, 130), rng.uniform(0.7, 1.0), t, alpha)
    if rng.random() > 0.4:
        draw_plant(draw, rng.randint(1000, 1400), H - rng.randint(60, 100), rng.uniform(0.8, 1.4), t, alpha)
    if rng.random() > 0.5:
        draw_clock(draw, rng.randint(400, W - 400), rng.randint(80, 150), rng.uniform(0.5, 0.8), t, alpha)
    draw_student(draw, desk_x, desk_y, rng.uniform(0.8, 1.1), t, alpha)
    reader_x = rng.randint(1300, 1700)
    draw_man(draw, reader_x, H - rng.randint(60, 100), rng.uniform(0.8, 1.0), t, alpha, pose=person2_pose)
    if rng.random() > 0.4:
        draw_sparkles(draw, t, (desk_x - 150, 0, desk_x + 150, H), alpha, rng.randint(6, 14))


def compose_city_scene(draw, t, alpha=255):
    rng = seeded("city")
    sky_t = rng.choice(["day", "warm", "cool"])
    draw_sky(draw, t, sky_t, alpha)
    draw_ground(draw, t, "stone", H // 2 + rng.randint(80, 120), alpha)
    draw_city_buildings(draw, H // 2 + rng.randint(80, 120), t, alpha)
    sun_x = rng.randint(W // 4, W - W // 4)
    sun_y = rng.randint(80, 250)
    if rng.random() > 0.3:
        draw_sun(draw, sun_x, sun_y, rng.randint(30, 50), t, alpha)
    draw_clouds(draw, t, alpha, rng.randint(2, 5))
    draw_birds(draw, t, alpha, rng.randint(1, 4))
    # Street lamps
    for i in range(rng.randint(2, 4)):
        lx = rng.randint(100, 1700)
        draw_rounded_rect(draw, lx, H // 2 + rng.randint(40, 80), 6, rng.randint(40, 60), 2, fill=_rgba((80, 80, 80), alpha))
        draw_rounded_rect(draw, lx - rng.randint(15, 25), H // 2 + rng.randint(90, 120), rng.randint(36, 56), 6, 2, fill=_rgba((80, 80, 80), alpha))
        draw_rounded_rect(draw, lx - rng.randint(8, 15), H // 2 + rng.randint(80, 100), rng.randint(6, 10), rng.randint(15, 25), 2, fill=_rgba((255, rng.randint(180, 240), rng.randint(100, 180)), alpha))
    # Cars
    for i in range(rng.randint(1, 3)):
        cx = rng.randint(300, 1600)
        car_color = (rng.randint(100, 220), rng.randint(40, 200), rng.randint(40, 200))
        draw_rounded_rect(draw, cx - rng.randint(20, 30), H - rng.randint(50, 70), rng.randint(40, 60), rng.randint(20, 30), 4, fill=_rgba(car_color, alpha))
        draw_rounded_rect(draw, cx - rng.randint(18, 27), H - rng.randint(45, 65), rng.randint(10, 15), rng.randint(8, 12), 2, fill=_rgba((180, 220, 240), alpha))
        draw_rounded_rect(draw, cx + rng.randint(8, 15), H - rng.randint(45, 65), rng.randint(10, 15), rng.randint(8, 12), 2, fill=_rgba((180, 220, 240), alpha))
        draw_circle(draw, cx - rng.randint(25, 35), H - rng.randint(25, 40), rng.randint(10, 14), fill=_rgba((40, 40, 40), alpha))
        draw_circle(draw, cx + rng.randint(25, 35), H - rng.randint(25, 40), rng.randint(10, 14), fill=_rgba((40, 40, 40), alpha))
    # People
    p1_x = rng.randint(100, 600)
    p2_x = rng.randint(1200, 1700)
    p1_pose = rng.choice(["walking", "standing", "looking_outside"])
    p2_pose = rng.choice(["standing", "walking", "pointing"])
    c1 = (rng.randint(40, 80) * 3, rng.randint(40, 80) * 3, rng.randint(40, 80) * 3)
    c2 = (rng.randint(40, 80) * 3, rng.randint(40, 80) * 3, rng.randint(40, 80) * 3)
    draw_person(draw, p1_x, H - rng.randint(30, 50), rng.uniform(0.8, 1.0), t, alpha, shirt_color=c1, pose=p1_pose)
    draw_person(draw, p2_x, H - rng.randint(30, 50), rng.uniform(0.8, 1.0), t, alpha, shirt_color=c2, pose=p2_pose)
    if rng.random() > 0.5:
        draw_sparkles(draw, t, (0, 0, W, H), alpha, rng.randint(4, 10))


def compose_classroom_scene(draw, t, alpha=255):
    draw_sky(draw, t, "day", alpha)
    draw_ground(draw, t, "floor", H // 2 + 80, alpha)
    draw_rounded_rect(draw, CX - 300, 40, 600, 250, 8, fill=_rgba((30, 80, 30), alpha), outline=_rgba((60, 60, 60), alpha), width=3)
    for i in range(3):
        bx = CX - 240 + i * 240
        draw_rounded_rect(draw, bx, 50, 100, 8, 2, fill=_rgba((255, 255, 220), alpha), outline=_rgba((100, 100, 100), alpha), width=1)
    draw.text((CX - 200, 160), "E = mc\u00b2", fill=_rgba((255, 255, 220), alpha))
    draw_clock(draw, CX, 100, 0.6, t, alpha)
    for i in range(3):
        dx = 300 + i * 500
        draw_window(draw, dx, 50, 160, 200, t, alpha)
    for row in range(3):
        for col in range(3):
            dx = 150 + col * 220
            dy = H // 2 + 100 + row * 120
            draw_desk(draw, dx, dy, 0.7, t, alpha)
            draw_chair(draw, dx, dy, 0.7, t, alpha, facing_right=(col < 1))
    draw_desk(draw, CX, H // 2 + 120, 1.0, t, alpha)
    draw_teacher(draw, CX, H // 2 + 120, 1.0, t, alpha)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 8)


def compose_river_scene(draw, t, alpha=255):
    draw_sky(draw, t, "day", alpha)
    draw_mountains_range(draw, t, alpha)
    draw_sun(draw, int(W * 0.2), int(H * 0.2), 50, t, alpha)
    draw_clouds(draw, t, alpha, 4)
    river_y = H // 2 + 40
    river_h = 300
    fill_gradient_v(draw, 0, river_y, W, river_y + river_h, (80, 160, 200), (40, 100, 160), alpha)
    for i in range(8):
        wy = river_y + 30 + i * 35
        wx = 100 * math.sin(t * 0.3 + i * 0.7) + i * 200
        draw.ellipse([int(wx - 40), int(wy - 3), int(wx + 40), int(wy + 3)], fill=_rgba((180, 220, 240), alpha // 3))
    for i in range(2):
        bx = 400 + i * 1000
        draw_rounded_rect(draw, bx - 200, river_y + 100, 60, 12, 3, fill=_rgba((120, 80, 50), alpha))
        draw_rounded_rect(draw, bx - 200, river_y + 80, 60, 20, 3, fill=_rgba((160, 120, 80), alpha))
        draw.line([(bx - 200 + 10, river_y + 100), (bx - 200 + 10, river_y + 140)], fill=_rgba((120, 80, 50), alpha), width=3)
        draw.line([(bx - 200 + 50, river_y + 100), (bx - 200 + 50, river_y + 140)], fill=_rgba((120, 80, 50), alpha), width=3)
    draw_rounded_rect(draw, 600, river_y + 140, 300, 14, 4, fill=_rgba((140, 100, 70), alpha))
    for i in range(4):
        px = 650 + i * 60
        for j in range(3):
            draw.line([(px + j * 3, river_y + 154), (px + j * 3, river_y + 180)], fill=_rgba((120, 80, 50), alpha), width=2)
    draw_ground(draw, t, "grass", river_y + river_h - 20, alpha)
    draw_trees_row(draw, river_y + river_h - 20, t, alpha, 4, (0.6, 1.0))
    draw_flowers_row(draw, H - 20, t, alpha, 4)
    draw_birds(draw, t, alpha, 3)


def compose_beach_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H // 2, (100, 180, 230), (200, 230, 250), alpha)
    draw_sun(draw, int(W * 0.8), int(H * 0.15), 55, t, alpha)
    draw_clouds(draw, t, alpha, 3)
    ocean_y = H // 2 + 60
    fill_gradient_v(draw, 0, ocean_y, W, ocean_y + 120, (60, 150, 200), (40, 120, 170), alpha)
    for i in range(5):
        wy = ocean_y + 20 + i * 25
        for wx in range(0, W, 120):
            ox = wx + 30 * math.sin(t * 0.4 + i + wx * 0.01)
            draw.ellipse([int(ox - 20), int(wy - 2), int(ox + 20), int(wy + 2)], fill=_rgba((200, 230, 250), alpha // 3))
    draw_ground(draw, t, "sand", ocean_y + 120, alpha)
    for i in range(3):
        cx = 300 + i * 600
        s = 0.7 + 0.3 * math.sin(i * 1.5)
        draw_pine_tree(draw, int(cx), H - 60, s, t, alpha)
    for i in range(2):
        ux = 500 + i * 800
        draw.line([(ux, H - 60), (ux - 20, H - 110), (ux + 20, H - 130), (ux + 20, H - 60)], fill=_rgba((220, 80, 80), alpha), width=3)
        draw.line([(ux, H - 60), (ux + 20, H - 110), (ux - 20, H - 130), (ux - 20, H - 60)], fill=_rgba((220, 80, 80), alpha), width=3)
        draw.line([(ux, H - 60), (ux, H - 60)], fill=_rgba((200, 200, 200), alpha), width=2)
    for i in range(6):
        sx = random.randint(50, W - 50)
        sy = H - 30 - random.randint(0, 20)
        draw_circle(draw, sx, sy, 3 + random.randint(0, 3), fill=_rgba((255, 240, 200), alpha), outline=_rgba((230, 210, 180), alpha), width=1)
    draw_birds(draw, t, alpha, 4)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 8)


def compose_temple_scene(draw, t, alpha=255):
    draw_sky(draw, t, "sunset", alpha)
    draw_ground(draw, t, "stone", H // 2 + 120, alpha)
    draw_sun(draw, int(W * 0.85), int(H * 0.2), 45, t, alpha)
    draw_clouds(draw, t, alpha, 3)
    tx = CX
    ty = H // 2 + 120
    roof_base = ty - 180
    draw.polygon([(tx - 160, roof_base), (tx, roof_base - 80), (tx + 160, roof_base)], fill=_rgba((180, 60, 60), alpha))
    draw.polygon([(tx - 130, roof_base + 40), (tx, roof_base - 40), (tx + 130, roof_base + 40)], fill=_rgba((160, 50, 50), alpha))
    draw_rounded_rect(draw, tx - 120, roof_base + 40, 240, 180, 4, fill=_rgba((220, 200, 170), alpha))
    for i in range(4):
        px = tx - 90 + i * 60
        draw.line([(px, roof_base + 40), (px, ty)], fill=_rgba((180, 160, 130), alpha), width=4)
    door_w, door_h = 50, 70
    draw_rounded_rect(draw, tx - door_w // 2, ty - door_h, door_w, door_h, 4, fill=_rgba((80, 50, 30), alpha))
    draw_circle(draw, tx + 15, ty - door_h // 2, 4, fill=_rgba((255, 200, 50), alpha))
    for i in range(2):
        lx = tx + (-1 if i == 0 else 1) * 250
        draw_rounded_rect(draw, lx - 20, ty - 140, 40, 140, 3, fill=_rgba((180, 60, 60), alpha))
        draw_circle(draw, lx, ty - 150, 15, fill=_rgba((255, 220, 150), alpha))
    for i in range(4):
        lan_x = tx - 150 + i * 100
        lan_y = roof_base - 10
        draw_rounded_rect(draw, lan_x - 5, lan_y, 10, 20, 2, fill=_rgba((200, 100, 80), alpha))
        draw_circle(draw, lan_x, lan_y + 15, 4, fill=_rgba((255, 200, 50), alpha))
    draw_tree(draw, 200, ty, 0.8, t, alpha)
    draw_tree(draw, 1700, ty, 0.9, t, alpha)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 10)


def compose_traditional_village_scene(draw, t, alpha=255):
    draw_sky(draw, t, "warm", alpha)
    draw_mountains_range(draw, t, alpha, (120, 140, 110))
    draw_ground(draw, t, "grass", H // 2 + 80, alpha)
    draw_sun(draw, int(W * 0.8), int(H * 0.2), 45, t, alpha)
    draw_clouds(draw, t, alpha, 3)
    for i in range(3):
        cx = 300 + i * 500
        s = 0.7 + 0.2 * i
        draw_house(draw, cx, H // 2 + 80, s, t, alpha)
    for i in range(2):
        fx = 150 + i * 1400
        for j in range(5):
            fy = H // 2 + 100 + j * 6
            draw.line([(fx, fy), (fx + 40, fy)], fill=_rgba((100, 70, 40), alpha // 2), width=1)
        draw.line([(fx + 20, H // 2 + 100), (fx + 20, H // 2 + 130)], fill=_rgba((100, 70, 40), alpha), width=2)
    well_cx = CX
    well_cy = H - 60
    draw_rounded_rect(draw, well_cx - 30, well_cy - 20, 60, 30, 6, fill=_rgba((150, 140, 130), alpha), outline=_rgba((120, 110, 100), alpha), width=2)
    draw_rounded_rect(draw, well_cx - 20, well_cy - 30, 40, 10, 3, fill=_rgba((120, 100, 80), alpha))
    draw.line([(well_cx - 25, well_cy - 30), (well_cx + 25, well_cy - 30)], fill=_rgba((100, 80, 60), alpha), width=2)
    draw_rounded_rect(draw, well_cx - 2, well_cy - 45, 4, 15, 1, fill=_rgba((100, 80, 60), alpha))
    path_y = H // 2 + 110
    for i in range(10):
        px = 60 + i * 180
        draw.ellipse([px, path_y, px + 30, path_y + 10], fill=_rgba((200, 180, 150), alpha // 2))
    draw_flowers_row(draw, H - 20, t, alpha, 5)
    draw_birds(draw, t, alpha, 3)


def compose_modern_house_scene(draw, t, alpha=255):
    draw_sky(draw, t, "day", alpha)
    draw_ground(draw, t, "grass", H // 2 + 80, alpha)
    draw_sun(draw, int(W * 0.15), int(H * 0.15), 45, t, alpha)
    draw_clouds(draw, t, alpha, 3)
    cx = CX + 200
    base_y = H // 2 + 80
    hx = cx - 130
    hy = base_y - 140
    draw_rounded_rect(draw, hx, hy, 260, 140, 6, fill=_rgba((230, 230, 240), alpha))
    draw.polygon([(hx - 15, hy), (cx, hy - 50), (hx + 275, hy)], fill=_rgba((100, 100, 110), alpha))
    for i in range(2):
        wx = hx + 20 + i * 140
        draw_rounded_rect(draw, wx, hy + 20, 100, 70, 4, fill=_rgba((180, 210, 240), alpha), outline=_rgba((150, 150, 160), alpha), width=2)
        draw.line([(wx + 50, hy + 20), (wx + 50, hy + 90)], fill=_rgba((150, 150, 160), alpha), width=2)
        draw.line([(wx, hy + 55), (wx + 100, hy + 55)], fill=_rgba((150, 150, 160), alpha), width=2)
    door_w, door_h = 40, 60
    draw_rounded_rect(draw, cx - door_w // 2, base_y - door_h, door_w, door_h, 4, fill=_rgba((80, 60, 50), alpha))
    draw_circle(draw, cx + 12, base_y - door_h // 2, 3, fill=_rgba((255, 200, 50), alpha))
    draw_plant(draw, hx - 40, base_y, 0.8, t, alpha)
    draw_plant(draw, hx + 300, base_y, 0.8, t, alpha)
    for i in range(4):
        fx = 50 + i * 60
        draw.line([(fx, base_y - 5), (fx, base_y - 5)], fill=_rgba((120, 100, 70), alpha), width=3)
        for j in range(4):
            fy = base_y - 5 - j * 5
            draw.line([(fx - 15, fy), (fx + 15, fy)], fill=_rgba((120, 100, 70), alpha // 2), width=1)
    garage_x = hx + 200
    garage_y = base_y - 60
    draw_rounded_rect(draw, garage_x, garage_y, 70, 60, 4, fill=_rgba((210, 210, 220), alpha), outline=_rgba((180, 180, 190), alpha), width=2)
    draw_person(draw, 600, base_y, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="standing")
    draw_flowers_row(draw, H - 20, t, alpha, 4)
    draw_birds(draw, t, alpha, 2)


def compose_bedroom_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (240, 230, 215), (220, 200, 180), alpha)
    draw_window(draw, W - 250, 40, 180, 260, t, alpha)
    bed_x, bed_y = 100, H - 120
    bed_w, bed_h = 400, 100
    draw_rounded_rect(draw, bed_x, bed_y - bed_h, bed_w, bed_h, 8, fill=_rgba((200, 210, 220), alpha))
    draw_rounded_rect(draw, bed_x + 20, bed_y - bed_h - 30, bed_w - 40, 40, 6, fill=_rgba((220, 200, 200), alpha))
    for i in range(2):
        px = bed_x + 60 + i * 300
        draw_rounded_rect(draw, px, bed_y - bed_h, 8, bed_h, 2, fill=_rgba((180, 180, 190), alpha))
    draw_rounded_rect(draw, bed_x + bed_w + 20, bed_y - 30, 80, 15, 3, fill=_rgba((120, 80, 50), alpha))
    draw_rounded_rect(draw, bed_x + bed_w + 20, bed_y - 30, 80, 15, 3, fill=_rgba((120, 80, 50), alpha))
    draw_rounded_rect(draw, bed_x + bed_w + 40, bed_y - 100, 40, 70, 4, fill=_rgba((180, 150, 120), alpha))
    draw_circle(draw, bed_x + bed_w + 60, bed_y - 110, 15, fill=_rgba((255, 220, 150), alpha))
    poster_x = CX + 200
    poster_y = 80
    draw_rounded_rect(draw, poster_x, poster_y, 120, 160, 4, fill=_rgba((255, 255, 240), alpha), outline=_rgba((100, 100, 100), alpha), width=2)
    draw_circle(draw, poster_x + 60, poster_y + 60, 20, fill=_rgba((200, 100, 120), alpha // 2))
    draw_circle(draw, poster_x + 40, poster_y + 110, 15, fill=_rgba((100, 180, 200), alpha // 2))
    draw_rounded_rect(draw, CX - 150, H - 80, 200, 15, 3, fill=_rgba((160, 120, 80), alpha))
    draw_rounded_rect(draw, CX - 150, H - 80, 200, 15, 3, fill=_rgba((160, 120, 80), alpha))
    draw_book(draw, CX - 100, H - 180, 30, 22, color=(200, 80, 80), t=t, alpha=alpha)
    draw_book(draw, CX - 60, H - 180, 25, 22, color=(80, 120, 200), t=t, alpha=alpha)
    draw_clock(draw, W - 120, 380, 0.5, t, alpha)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 6)


def compose_workspace_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (235, 240, 245), (215, 220, 230), alpha)
    draw_ground(draw, t, "floor", H // 2 + 100, alpha)
    draw_window(draw, W - 300, 40, 250, 380, t, alpha)
    draw_desk(draw, CX - 50, H - 80, 1.3, t, alpha)
    draw_chair(draw, CX - 50, H - 80, 1.2, t, alpha, facing_right=True)
    draw_laptop(draw, CX - 50, H - 200, 1.0, t, alpha)
    monitor_w, monitor_h = 160, 100
    mx = CX - 50 - monitor_w // 2
    my = H - 250
    draw_rounded_rect(draw, mx, my, monitor_w, monitor_h, 4, fill=_rgba((60, 60, 70), alpha))
    draw_rounded_rect(draw, mx + 10, my + 10, monitor_w - 20, monitor_h - 20, 3, fill=_rgba((160, 190, 230), alpha))
    draw_rounded_rect(draw, CX - 50 - 8, my + monitor_h, 16, 20, 2, fill=_rgba((80, 80, 90), alpha))
    draw_rounded_rect(draw, CX - 50 - 50, my + monitor_h + 20, 100, 8, 2, fill=_rgba((80, 80, 90), alpha))
    wb_x, wb_y = 60, 80
    wb_w, wb_h = 300, 200
    draw_rounded_rect(draw, wb_x, wb_y, wb_w, wb_h, 5, fill=_rgba((240, 240, 245), alpha), outline=_rgba((180, 180, 190), alpha), width=3)
    for i in range(3):
        dot_x = wb_x + 20 + i * 40
        draw_circle(draw, dot_x, wb_y + 30, 3, fill=_rgba((200, 80, 80), alpha))
        draw_circle(draw, dot_x, wb_y + 50, 3, fill=_rgba((80, 120, 200), alpha))
        draw_circle(draw, dot_x, wb_y + 70, 3, fill=_rgba((80, 160, 80), alpha))
    draw_plant(draw, 1800, H - 80, 1.2, t, alpha)
    draw_person(draw, CX - 50, H - 80, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="working")
    draw_clock(draw, W - 120, 80, 0.5, t, alpha)
    draw_sparkles(draw, t, (CX - 200, 0, CX + 200, H), alpha, 6)


def compose_airport_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (200, 210, 220), (170, 180, 190), alpha)
    draw_ground(draw, t, "stone", H // 2 + 130, alpha)
    for i in range(3):
        wx = 80 + i * 600
        draw_rounded_rect(draw, wx, 30, 200, 350, 6, fill=_rgba((180, 210, 240), alpha), outline=_rgba((150, 150, 160), alpha), width=3)
        draw.line([(wx + 100, 30), (wx + 100, 380)], fill=_rgba((150, 150, 160), alpha), width=2)
        draw.line([(wx, 205), (wx + 200, 205)], fill=_rgba((150, 150, 160), alpha), width=2)
    board_x, board_y = CX - 180, 50
    draw_rounded_rect(draw, board_x, board_y, 360, 200, 6, fill=_rgba((30, 30, 50), alpha))
    for i in range(6):
        row_y = board_y + 20 + i * 28
        draw_rounded_rect(draw, board_x + 15, row_y, 330, 20, 2, fill=_rgba((50, 50, 70), alpha))
        text_c = [(255, 220, 100), (100, 200, 100), (200, 200, 200)][i % 3]
        draw.text((board_x + 20, row_y + 2), f"FL{i + 100}: {['NEW YORK','LONDON','TOKYO','PARIS','DUBAI','SYDNEY'][i]}", fill=_rgba(text_c, alpha))
    for i in range(4):
        cx = 200 + i * 450
        draw_rounded_rect(draw, cx - 25, H - 130, 50, 30, 5, fill=_rgba((60, 60, 70), alpha))
        draw_rounded_rect(draw, cx - 22, H - 127, 44, 8, 2, fill=_rgba((200, 80, 80), alpha))
    plane_x = W - 300
    plane_y = H // 2 + 60
    draw_ellipse(draw, plane_x, plane_y, 100, 20, fill=_rgba((220, 220, 230), alpha))
    draw_ellipse(draw, plane_x, plane_y - 20, 60, 18, fill=_rgba((200, 200, 210), alpha))
    draw_rounded_rect(draw, plane_x - 30, plane_y - 12, 20, 10, 3, fill=_rgba((150, 150, 160), alpha))
    draw_rounded_rect(draw, plane_x - 40, plane_y + 5, 15, 6, 2, fill=_rgba((150, 150, 160), alpha))
    draw_rounded_rect(draw, plane_x - 40, plane_y - 15, 15, 6, 2, fill=_rgba((150, 150, 160), alpha))
    draw_person(draw, 300, H - 40, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="standing")
    draw_person(draw, 1500, H - 40, 0.9, t, alpha, shirt_color=(220, 100, 120), pose="walking")
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 6)


def compose_train_station_scene(draw, t, alpha=255):
    draw_sky(draw, t, "cool", alpha)
    draw_ground(draw, t, "stone", H // 2 + 100, alpha)
    roof_y = 40
    draw_rounded_rect(draw, 0, roof_y, W, 30, 5, fill=_rgba((120, 120, 130), alpha))
    for i in range(10):
        px = 80 + i * 180
        draw.line([(px, roof_y + 30), (px, roof_y + 100)], fill=_rgba((100, 100, 110), alpha), width=4)
    track_y = H - 80
    for i in range(4):
        ty = track_y + i * 12
        draw.line([(0, ty), (W, ty)], fill=_rgba((100, 100, 110), alpha), width=2)
    for i in range(30):
        tx = i * 65
        for j in range(2):
            draw.line([(tx, track_y + 2 + j * 12), (tx + 30, track_y + 2 + j * 12)], fill=_rgba((180, 180, 190), alpha), width=3)
    train_x = 100
    train_y = track_y - 100
    draw_rounded_rect(draw, train_x, train_y, 500, 100, 8, fill=_rgba((200, 80, 80), alpha))
    draw_rounded_rect(draw, train_x + 10, train_y + 10, 120, 80, 4, fill=_rgba((180, 210, 240), alpha))
    draw_rounded_rect(draw, train_x + 140, train_y + 10, 200, 80, 4, fill=_rgba((180, 210, 240), alpha))
    draw_rounded_rect(draw, train_x + 350, train_y + 10, 120, 80, 4, fill=_rgba((180, 210, 240), alpha))
    for i in range(3):
        wy = train_y - 8 + i * 40
        draw_circle(draw, train_x + 50 + i * 200, wy, 5, fill=_rgba((255, 220, 100), alpha))
    for i in range(3):
        wh_x = train_x + 100 + i * 150
        draw_rounded_rect(draw, wh_x, train_y + 30, 30, 40, 3, fill=_rgba((200, 200, 210), alpha))
    draw_clock(draw, CX, 80, 0.7, t, alpha)
    for i in range(2):
        bx = CX - 100 + i * 200
        draw_rounded_rect(draw, bx - 40, H - 160, 80, 40, 6, fill=_rgba((60, 80, 60), alpha))
        draw_rounded_rect(draw, bx - 35, H - 155, 70, 8, 2, fill=_rgba((100, 140, 100), alpha))
    draw_man(draw, 800, H - 40, 0.9, t, alpha, pose="standing")
    draw_woman(draw, 1200, H - 40, 0.9, t, alpha, pose="reading")
    draw_child(draw, 1050, H - 40, 0.8, t, alpha, pose="standing")
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 6)


def compose_subway_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (220, 220, 225), (190, 190, 200), alpha)
    for i in range(2):
        wall_light = 30 + i * (W - 60)
        draw_rounded_rect(draw, wall_light, 20, 30, 50, 5, fill=_rgba((255, 240, 200), alpha))
        draw_rounded_rect(draw, wall_light + 5, 20, 4, 50, 1, fill=_rgba((255, 255, 220), alpha // 2))
    door_x = CX - 60
    draw_rounded_rect(draw, door_x, 60, 120, H - 80, 8, fill=_rgba((180, 180, 190), alpha), outline=_rgba((100, 100, 110), alpha), width=4)
    draw.line([(door_x + 60, 60), (door_x + 60, H - 20)], fill=_rgba((100, 100, 110), alpha), width=3)
    draw_circle(draw, door_x + 20, 300, 5, fill=_rgba((200, 200, 80), alpha))
    draw_circle(draw, door_x + 100, 300, 5, fill=_rgba((200, 200, 80), alpha))
    for side in [-1, 1]:
        sx = CX + side * 250
        for i in range(4):
            sy = 120 + i * 200
            draw_rounded_rect(draw, sx - 60, sy, 120, 50, 6, fill=_rgba((80, 100, 120), alpha))
            draw_rounded_rect(draw, sx - 55, sy + 5, 110, 10, 3, fill=_rgba((120, 140, 160), alpha))
    for i in range(4):
        hx = CX - 300 + i * 200
        draw.line([(hx, 60), (hx, H - 20)], fill=_rgba((150, 150, 160), alpha), width=4)
    for i in range(6):
        rx = 100 + i * 300
        draw_circle(draw, rx, 80, 4, fill=_rgba((255, 220, 100), alpha))
    map_x, map_y = W - 250, 60
    draw_rounded_rect(draw, map_x, map_y, 200, 250, 4, fill=_rgba((240, 240, 245), alpha), outline=_rgba((180, 180, 190), alpha), width=2)
    for i in range(5):
        my = map_y + 20 + i * 45
        draw.line([(map_x + 15, my), (map_x + 185, my)], fill=_rgba((200, 80, 80), alpha), width=3)
        draw_circle(draw, map_x + 15, my, 5, fill=_rgba((80, 80, 80), alpha))
    draw_person(draw, 400, H - 40, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="standing")
    draw_person(draw, 800, H - 40, 0.9, t, alpha, shirt_color=(220, 100, 120), pose="reading")
    draw_man(draw, 1400, H - 40, 0.9, t, alpha, pose="standing")
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 5)


def compose_rooftop_scene(draw, t, alpha=255):
    draw_sky(draw, t, "sunset", alpha)
    draw_sun(draw, int(W * 0.8), int(H * 0.25), 60, t, alpha)
    draw_clouds(draw, t, alpha, 4)
    draw_city_buildings(draw, H // 2 + 100, t, alpha)
    roof_y = H - 180
    fill_gradient_v(draw, 0, roof_y, W, H, (100, 100, 110), (70, 70, 80), alpha)
    draw.line([(0, roof_y), (W, roof_y)], fill=_rgba((150, 150, 160), alpha), width=3)
    for i in range(6):
        rail_x = 100 + i * 300
        draw.line([(rail_x, roof_y), (rail_x, roof_y - 40)], fill=_rgba((120, 120, 130), alpha), width=3)
        if i < 5:
            draw.line([(rail_x, roof_y - 40), (rail_x + 300, roof_y - 40)], fill=_rgba((120, 120, 130), alpha), width=2)
    table_x = CX - 100
    table_y = roof_y + 40
    draw_rounded_rect(draw, table_x, table_y, 200, 10, 3, fill=_rgba((180, 140, 100), alpha))
    draw.line([(table_x + 20, table_y + 10), (table_x + 20, table_y + 50)], fill=_rgba((120, 80, 50), alpha), width=3)
    draw.line([(table_x + 180, table_y + 10), (table_x + 180, table_y + 50)], fill=_rgba((120, 80, 50), alpha), width=3)
    draw_chair(draw, CX - 130, roof_y + 80, 0.9, t, alpha, facing_right=True)
    draw_chair(draw, CX + 130, roof_y + 80, 0.9, t, alpha, facing_right=False)
    umbrella_cx = CX
    umbrella_cy = roof_y - 20
    draw.polygon([(umbrella_cx - 80, umbrella_cy), (umbrella_cx, umbrella_cy - 80), (umbrella_cx + 80, umbrella_cy)], fill=_rgba((220, 120, 80), alpha))
    draw.polygon([(umbrella_cx - 80, umbrella_cy), (umbrella_cx, umbrella_cy - 40), (umbrella_cx, umbrella_cy)], fill=_rgba((200, 100, 60), alpha))
    draw.line([(umbrella_cx, umbrella_cy), (umbrella_cx, umbrella_cy + 60)], fill=_rgba((150, 100, 60), alpha), width=3)
    draw_plant(draw, W - 120, roof_y + 80, 1.0, t, alpha)
    draw_plant(draw, 120, roof_y + 80, 0.8, t, alpha)
    draw_person(draw, CX - 130, roof_y + 80, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="reading")
    draw_person(draw, CX + 130, roof_y + 80, 0.9, t, alpha, shirt_color=(220, 100, 120), pose="pointing")
    draw_birds(draw, t, alpha, 4)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 8)


def compose_museum_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (200, 190, 180), (160, 150, 140), alpha)
    draw_ground(draw, t, "stone", H // 2 + 120, alpha)
    for i in range(4):
        px = 100 + i * 450
        draw_rounded_rect(draw, px, 80, 280, 220, 8, fill=_rgba((220, 200, 180), alpha), outline=_rgba((180, 160, 140), alpha), width=4)
        inner = (200, 180, 160)
        draw_rounded_rect(draw, px + 15, 95, 250, 190, 4, fill=_rgba(inner, alpha))
        cx2 = px + 140
        cy2 = 190
        draw_circle(draw, cx2, cy2, 30, fill=_rgba((140, 200, 220), alpha // 2))
        draw_circle(draw, cx2 - 20, cy2 - 10, 20, fill=_rgba((220, 160, 140), alpha // 2))
        draw_circle(draw, cx2 + 25, cy2 + 15, 18, fill=_rgba((160, 200, 140), alpha // 2))
    for i in range(2):
        ped_x = 300 + i * 900
        draw_rounded_rect(draw, ped_x - 20, H // 2 + 50, 40, 60, 4, fill=_rgba((200, 200, 200), alpha), outline=_rgba((150, 150, 150), alpha), width=2)
        draw_rounded_rect(draw, ped_x - 40, H // 2 + 30, 80, 20, 4, fill=_rgba((180, 180, 180), alpha))
        draw_circle(draw, ped_x, H // 2 + 10, 12, fill=_rgba((255, 215, 0), alpha))
        for j in range(2):
            rope_x = ped_x + (1 if j == 0 else -1) * 35
            draw.line([(rope_x, H // 2 + 30), (rope_x + (1 if j == 0 else -1) * 80, H // 2 + 80)], fill=_rgba((200, 80, 80), alpha), width=2)
            draw_circle(draw, rope_x + (1 if j == 0 else -1) * 80, H // 2 + 80, 4, fill=_rgba((200, 80, 80), alpha))
    for i in range(4):
        sx = 200 + i * 450
        sy = 80
        draw_rounded_rect(draw, sx - 8, sy - 8, 16, 16, 8, fill=_rgba((255, 240, 200), alpha))
        a = math.pi / 4 + t * 0.2 + i
        lx = sx + 60 * math.cos(a)
        ly = sy + 60 * math.sin(a)
        draw.line([(sx, sy), (int(lx), int(ly))], fill=_rgba((255, 240, 200), alpha // 3), width=20)
    draw_person(draw, 600, H - 40, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="thinking")
    draw_person(draw, 1400, H - 40, 0.9, t, alpha, shirt_color=(220, 100, 120), pose="pointing")
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 8)


def compose_laboratory_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (230, 235, 240), (200, 210, 220), alpha)
    draw_ground(draw, t, "stone", H // 2 + 100, alpha)
    for i in range(2):
        sx = 80 + i * 900
        sy = 100
        draw_rounded_rect(draw, sx, sy, 300, 450, 5, fill=_rgba((180, 160, 130), alpha))
        for j in range(4):
            sh_y = sy + 40 + j * 100
            draw.line([(sx, sh_y), (sx + 300, sh_y)], fill=_rgba((140, 120, 90), alpha), width=4)
            for k in range(3):
                bx = sx + 20 + k * 90
                colors = [(200, 180, 100), (140, 180, 220), (220, 140, 160)]
                draw_rounded_rect(draw, bx, sh_y + 10, 60, 30, 3, fill=_rgba(colors[k % 3], alpha // 2))
                draw_rounded_rect(draw, bx + 15, sh_y, 30, 10, 2, fill=_rgba((150, 150, 160), alpha))
    micro_cx = CX + 200
    micro_cy = H - 200
    draw_rounded_rect(draw, micro_cx - 30, micro_cy - 30, 60, 50, 4, fill=_rgba((80, 80, 90), alpha))
    draw_rounded_rect(draw, micro_cx - 15, micro_cy - 50, 30, 20, 3, fill=_rgba((60, 60, 70), alpha))
    draw_rounded_rect(draw, micro_cx - 10, micro_cy - 70, 20, 20, 3, fill=_rgba((150, 180, 200), alpha))
    for i in range(3):
        a = t * 0.3 + i * 2.1
        tx = micro_cx + 25 * math.cos(a)
        ty = micro_cy - 60 + 15 * math.sin(a)
        draw_rounded_rect(draw, int(tx - 3), int(ty - 8), 6, 16, 2, fill=_rgba((200 + i * 20, 100, 100 + i * 30), alpha))
    desk_cx = CX - 200
    draw_desk(draw, desk_cx, H - 80, 1.0, t, alpha)
    draw_laptop(draw, desk_cx, H - 200, 0.8, t, alpha)
    for i in range(3):
        tx = CX - 300 + i * 30
        ty = H - 120
        draw_rounded_rect(draw, tx, ty, 12, 20, 3, fill=_rgba((200, 200, 210), alpha), outline=_rgba((150, 150, 160), alpha), width=1)
        draw_rounded_rect(draw, tx + 2, ty - 8, 8, 8, 2, fill=_rgba((100, 180, 200), alpha // 2))
    draw_person(draw, CX - 200, H - 80, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="working")
    draw_clock(draw, W - 100, 80, 0.5, t, alpha)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 8)


def compose_startup_office_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (240, 245, 250), (215, 225, 235), alpha)
    draw_ground(draw, t, "floor", H // 2 + 80, alpha)
    for i in range(2):
        wx = 60 + i * (W - 200)
        draw_rounded_rect(draw, wx, 30, 300, 400, 8, fill=_rgba((200, 230, 250), alpha), outline=_rgba((150, 150, 160), alpha), width=3)
        draw.line([(wx + 150, 30), (wx + 150, 430)], fill=_rgba((150, 150, 160), alpha), width=2)
        draw.line([(wx, 230), (wx + 300, 230)], fill=_rgba((150, 150, 160), alpha), width=2)
    wb_x, wb_y = CX - 200, 60
    draw_rounded_rect(draw, wb_x, wb_y, 400, 250, 6, fill=_rgba((235, 235, 240), alpha), outline=_rgba((180, 180, 190), alpha), width=3)
    for i in range(5):
        my = wb_y + 30 + i * 40
        draw.line([(wb_x + 20, my), (wb_x + 380, my)], fill=_rgba((100, 100, 110), alpha), width=2)
        draw_rounded_rect(draw, wb_x + 20, my, 60, 15, 3, fill=_rgba((200, 220, 240), alpha))
        draw_rounded_rect(draw, wb_x + 100, my, 40, 15, 3, fill=_rgba((220, 200, 240), alpha))
        draw_rounded_rect(draw, wb_x + 160, my, 80, 15, 3, fill=_rgba((200, 240, 220), alpha))
    bb_x = CX - 300
    bb_y = H - 100
    draw_ellipse(draw, bb_x, bb_y, 50, 35, fill=_rgba((180, 100, 120), alpha))
    draw_ellipse(draw, bb_x + 100, bb_y - 10, 45, 30, fill=_rgba((100, 160, 180), alpha))
    for i in range(2):
        desk_x = 200 + i * 900
        draw_rounded_rect(draw, desk_x - 60, H - 160, 120, 80, 5, fill=_rgba((80, 80, 90), alpha))
        draw_laptop(draw, desk_x, H - 200, 0.7, t, alpha)
        draw_person(draw, desk_x, H - 80, 0.8, t, alpha, shirt_color=(66, 133, 244), pose="working")
    draw_plant(draw, W - 100, H - 80, 1.2, t, alpha)
    draw_plant(draw, 100, H - 80, 1.0, t, alpha)
    draw_clock(draw, CX + 500, 80, 0.6, t, alpha)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 10)


def compose_university_scene(draw, t, alpha=255):
    draw_sky(draw, t, "day", alpha)
    draw_ground(draw, t, "grass", H // 2 + 80, alpha)
    draw_sun(draw, int(W * 0.8), int(H * 0.2), 45, t, alpha)
    draw_clouds(draw, t, alpha, 4)
    build_cx = CX + 200
    build_y = H // 2 + 80
    draw_rounded_rect(draw, build_cx - 200, build_y - 200, 400, 200, 8, fill=_rgba((220, 200, 170), alpha))
    draw_rounded_rect(draw, build_cx - 220, build_y - 180, 440, 180, 6, fill=_rgba((200, 180, 150), alpha))
    for i in range(4):
        col_x = build_cx - 160 + i * 105
        draw_rounded_rect(draw, col_x, build_y - 180, 15, 180, 3, fill=_rgba((180, 160, 130), alpha))
    draw.polygon([(build_cx - 220, build_y - 180), (build_cx, build_y - 250), (build_cx + 220, build_y - 180)], fill=_rgba((160, 80, 60), alpha))
    for i in range(2):
        wx = build_cx - 130 + i * 260
        draw_window(draw, wx, build_y - 160, 100, 130, t, alpha)
    door_w, door_h = 40, 50
    draw_rounded_rect(draw, build_cx - door_w // 2, build_y - door_h, door_w, door_h, 4, fill=_rgba((80, 60, 50), alpha))
    fountain_cx = CX - 250
    fountain_cy = H - 80
    draw_ellipse(draw, fountain_cx, fountain_cy, 60, 25, fill=_rgba((150, 200, 230), alpha))
    draw_ellipse(draw, fountain_cx, fountain_cy - 5, 50, 20, fill=_rgba((180, 220, 245), alpha))
    for i in range(3):
        a = t * 0.5 + i * 2.1
        fx = fountain_cx + 15 * math.cos(a)
        fy = fountain_cy - 15 + 20 * math.sin(t * 0.3 + i)
        draw_circle(draw, int(fx), int(fy), 3, fill=_rgba((200, 230, 255), alpha))
    for i in range(3):
        bx = 200 + i * 150
        draw_rounded_rect(draw, bx - 40, H - 100, 80, 20, 4, fill=_rgba((120, 80, 50), alpha))
        draw_rounded_rect(draw, bx - 35, H - 95, 70, 6, 2, fill=_rgba((160, 120, 80), alpha))
    draw_trees_row(draw, H // 2 + 80, t, alpha, 3, (0.6, 0.8))
    draw_student(draw, 500, H - 40, 1.0, t, alpha)
    draw_student(draw, 800, H - 40, 0.9, t + 0.5, alpha)
    draw_teacher(draw, 1200, H - 40, 1.0, t + 0.3, alpha)
    draw_birds(draw, t, alpha, 3)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 8)


def compose_book_store_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (220, 200, 180), (190, 170, 150), alpha)
    draw_ground(draw, t, "wood", H // 2 + 100, alpha)
    for col in range(3):
        sx = 40 + col * 300
        draw_bookshelf(draw, sx, 80, 250, 650, t, alpha)
    for col in range(2):
        sx = W - 40 - 250 - col * 320
        draw_bookshelf(draw, sx, 80, 250, 650, t, alpha)
    table_cx = CX
    draw_table(draw, table_cx, H - 80, 1.5, t, alpha)
    for i in range(5):
        bx = table_cx - 120 + i * 55
        by = H - 180
        c = [(200, 80, 80), (80, 120, 200), (60, 160, 100), (200, 160, 60), (140, 80, 160)][i]
        draw_book(draw, bx, by, 40, 28, color=c, t=t, alpha=alpha)
    lamp_cx = CX + 250
    lamp_cy = H - 200
    draw_rounded_rect(draw, lamp_cx - 3, lamp_cy + 20, 6, 80, 2, fill=_rgba((100, 80, 60), alpha))
    draw_rounded_rect(draw, lamp_cx - 20, lamp_cy, 40, 8, 4, fill=_rgba((180, 150, 100), alpha))
    draw.polygon([(lamp_cx - 25, lamp_cy), (lamp_cx + 25, lamp_cy), (lamp_cx, lamp_cy - 40)], fill=_rgba((200, 180, 140), alpha))
    for i in range(2):
        cx_ch = 600 + i * 500
        draw_chair(draw, cx_ch, H - 80, 1.0, t, alpha, facing_right=(i == 0))
    draw_person(draw, 600, H - 80, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="reading")
    draw_person(draw, 1100, H - 80, 0.9, t, alpha, shirt_color=(220, 100, 120), pose="thinking")
    draw_clock(draw, CX, 80, 0.6, t, alpha)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 8)


def compose_park_scene(draw, t, alpha=255):
    draw_sky(draw, t, "day", alpha)
    draw_ground(draw, t, "grass", H // 2 + 80, alpha)
    draw_sun(draw, int(W * 0.85), int(H * 0.2), 50, t, alpha)
    draw_clouds(draw, t, alpha, 4)
    draw_trees_row(draw, H // 2 + 80, t, alpha, 5, (0.7, 1.3))
    pond_cx = CX - 200
    pond_cy = H - 120
    draw_ellipse(draw, pond_cx, pond_cy, 150, 60, fill=_rgba((100, 180, 210), alpha))
    draw_ellipse(draw, pond_cx, pond_cy - 5, 130, 50, fill=_rgba((140, 200, 230), alpha // 2))
    for i in range(4):
        wx = pond_cx - 100 + i * 60 + 20 * math.sin(t * 0.2 + i)
        wy = pond_cy - 10 + 8 * math.sin(t * 0.3 + i * 1.5)
        draw.ellipse([int(wx - 15), int(wy - 2), int(wx + 15), int(wy + 2)], fill=_rgba((180, 220, 240), alpha // 2))
    for i in range(3):
        dx = pond_cx - 60 + i * 50
        dy = pond_cy - 5 + 5 * math.sin(t * 0.5 + i * 2)
        draw_circle(draw, dx, int(dy), 4, fill=_rgba((255, 220, 50), alpha))
        draw_ellipse(draw, dx, int(dy + 4), 5, 3, fill=_rgba((255, 200, 50), alpha))
        draw.line([(dx, dy + 4), (dx, dy + 12)], fill=_rgba((200, 150, 50), alpha), width=1)
    bench_cx = CX + 250
    draw_rounded_rect(draw, bench_cx - 50, H - 100, 100, 15, 4, fill=_rgba((120, 80, 50), alpha))
    draw_rounded_rect(draw, bench_cx - 50, H - 120, 100, 15, 4, fill=_rgba((140, 100, 60), alpha))
    draw.line([(bench_cx - 40, H - 105), (bench_cx - 40, H - 50)], fill=_rgba((100, 70, 40), alpha), width=3)
    draw.line([(bench_cx + 40, H - 105), (bench_cx + 40, H - 50)], fill=_rgba((100, 70, 40), alpha), width=3)
    draw_flowers_row(draw, H - 20, t, alpha, 8)
    draw_birds(draw, t, alpha, 4)
    draw_person(draw, 600, H - 40, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="reading")
    draw_person(draw, 1400, H - 40, 0.9, t, alpha, shirt_color=(220, 100, 120), pose="standing")
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 8)


def compose_street_scene(draw, t, alpha=255):
    draw_sky(draw, t, "day", alpha)
    draw_ground(draw, t, "stone", H // 2 + 80, alpha)
    draw_sun(draw, int(W * 0.2), int(H * 0.15), 45, t, alpha)
    draw_clouds(draw, t, alpha, 3)
    for side in [-1, 1]:
        for i in range(3):
            bx = CX + side * (i * 160 + 160)
            bw = 120
            bh = 160 + i * 20
            draw_rounded_rect(draw, bx - bw // 2, H // 2 + 80 - bh, bw, bh, 4, fill=_rgba((180 + i * 20, 170 + i * 10, 150 + i * 15), alpha))
            for _ in range(3):
                wx = bx - 30 + random.randint(0, 50)
                wy = H // 2 + 80 - bh + 20 + random.randint(0, bh - 50)
                draw_rounded_rect(draw, wx, wy, 12, 10, 2, fill=_rgba((255, 240, 180), random.randint(100, 200)))
    road_y = H - 120
    for i in range(3):
        ry = road_y + i * 30
        draw.line([(0, ry), (W, ry)], fill=_rgba((80, 80, 90), alpha), width=2)
    for i in range(10):
        lm = i * 200
        dash = 40 if (i + int(t * 2)) % 2 == 0 else 0
        draw.line([(lm, road_y + 15), (lm + dash, road_y + 15)], fill=_rgba((255, 220, 100), alpha), width=3)
    car_cx = int(W * 0.5 + 200 * math.sin(t * 0.1))
    draw_rounded_rect(draw, car_cx - 50, road_y - 30, 100, 30, 6, fill=_rgba((200, 80, 80), alpha))
    draw_rounded_rect(draw, car_cx - 35, road_y - 45, 70, 20, 4, fill=_rgba((180, 60, 60), alpha))
    draw_rounded_rect(draw, car_cx - 30, road_y - 42, 60, 12, 2, fill=_rgba((180, 210, 240), alpha))
    draw_circle(draw, car_cx - 30, road_y, 10, fill=_rgba((40, 40, 40), alpha))
    draw_circle(draw, car_cx + 30, road_y, 10, fill=_rgba((40, 40, 40), alpha))
    for i in range(3):
        lx = 200 + i * 600
        draw_rounded_rect(draw, lx - 4, H // 2 + 70, 8, 50, 2, fill=_rgba((120, 120, 130), alpha))
        draw_rounded_rect(draw, lx - 15, H // 2 + 115, 30, 8, 3, fill=_rgba((120, 120, 130), alpha))
        draw_rounded_rect(draw, lx - 10, H // 2 + 100, 8, 15, 2, fill=_rgba((255, 240, 200), alpha))
    draw_man(draw, 600, H - 40, 0.9, t, alpha, pose="standing")
    draw_woman(draw, 1200, H - 40, 0.9, t, alpha, pose="walking")
    draw_birds(draw, t, alpha, 3)


def compose_night_city_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (10, 10, 40), (30, 30, 60), alpha)
    draw_moon(draw, int(W * 0.8), int(H * 0.15), 40, t, alpha)
    for i in range(60):
        sx = random.randint(0, W)
        sy = random.randint(0, H // 3)
        sr = random.randint(1, 2)
        draw_circle(draw, sx, sy, sr, fill=_rgba((255, 255, 255), random.randint(100, 200)))
    draw_city_buildings(draw, H // 2 + 100, t, alpha)
    for i in range(15):
        nx = random.randint(100, W - 100)
        ny = random.randint(H // 2 + 50, H - 100)
        draw_rounded_rect(draw, nx, ny, 12, 8, 2, fill=_rgba((255, 220, 100), random.randint(100, 220)))
    for i in range(5):
        sx = 150 + i * 380
        draw_rounded_rect(draw, sx - 4, H // 2 + 70, 8, 50, 2, fill=_rgba((80, 80, 90), alpha))
        draw_rounded_rect(draw, sx - 15, H // 2 + 115, 30, 8, 3, fill=_rgba((80, 80, 90), alpha))
        draw_rounded_rect(draw, sx - 10, H // 2 + 100, 8, 15, 2, fill=_rgba((255, 240, 200), alpha))
    for i in range(3):
        sign_x = 200 + i * 600
        sign_colors = [(255, 50, 50), (50, 200, 50), (50, 100, 255)]
        draw_rounded_rect(draw, sign_x - 40, H // 2 + 40, 80, 25, 5, fill=_rgba(sign_colors[i], alpha))
        draw_rounded_rect(draw, sign_x - 2, H // 2 + 65, 4, 15, 1, fill=_rgba((120, 120, 130), alpha))
    for i in range(20):
        fx = random.randint(0, W)
        fy = random.randint(H // 2 + 80, H)
        draw_circle(draw, fx, fy, 2, fill=_rgba((255, 200, 50), random.randint(30, 100)))
    draw_person(draw, 600, H - 40, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="standing")
    draw_person(draw, 1400, H - 40, 0.9, t, alpha, shirt_color=(220, 100, 120), pose="walking")
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 12)


def compose_sky_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (135, 206, 235), (200, 230, 250), alpha)
    draw_sun(draw, int(W * 0.5), int(H * 0.25), 60, t, alpha)
    draw_clouds(draw, t, alpha, 6)
    for i in range(5):
        bx = 100 + i * 350 + 30 * math.sin(t * 0.05 + i)
        by = 250 + i * 30 + 20 * math.sin(t * 0.04 + i * 0.7)
        draw_cloud(draw, int(bx), int(by), 0.8 + 0.4 * math.sin(t * 0.02 + i), t, alpha)
    for i in range(3):
        a = t * 0.2 + i * 2.1
        bx = CX + 200 * math.cos(a)
        by = 200 + 100 * math.sin(a) + 50 * math.sin(t * 0.1 + i)
        draw_ellipse(draw, int(bx), int(by), 60, 30, fill=_rgba((255, 150, 100), alpha // 3))
        draw_ellipse(draw, int(bx) + 10, int(by) - 5, 40, 20, fill=_rgba((255, 180, 130), alpha // 4))
    for i in range(2):
        rx = 300 + i * 800
        for j in range(6):
            c = [(255, 50, 50), (255, 150, 50), (255, 220, 50), (50, 200, 50), (50, 100, 255), (150, 50, 200)][j]
            draw.arc([(rx, 400 + j * 15), (rx + 200, 400 + j * 15 + 30)], 0, 180, fill=_rgba(c, alpha // 2), width=6)
    for i in range(4):
        bx = 200 + i * 450
        by = 100 + 50 * math.sin(t * 0.08 + i)
        draw_bird(draw, int(bx), int(by), 1.2 + 0.3 * math.sin(t * 0.1 + i), t, alpha)
    draw_birds(draw, t, alpha, 5)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 10)


def compose_space_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (5, 5, 30), (15, 10, 50), alpha)
    fill_radial_gradient(draw, W // 3, H // 3, 500, (40, 10, 60, 80), (5, 5, 30, 0), alpha // 2, 30)
    fill_radial_gradient(draw, W * 2 // 3, H * 2 // 3, 400, (10, 30, 60, 60), (5, 5, 30, 0), alpha // 2, 30)
    for i in range(80):
        sx = random.randint(0, W)
        sy = random.randint(0, H)
        sr = random.uniform(0.5, 2.5)
        sb = random.uniform(0.3, 1.0)
        draw_circle(draw, sx, sy, int(sr), fill=_rgba((255, 255, 255), int(150 * sb)))
    planet_cx = int(W * 0.75)
    planet_cy = int(H * 0.35)
    draw_circle(draw, planet_cx, planet_cy, 50, fill=_rgba((100, 150, 200), alpha))
    draw_circle(draw, planet_cx - 5, planet_cy - 5, 45, fill=_rgba((120, 170, 220), alpha // 2))
    draw.ellipse([(planet_cx - 65, planet_cy - 10), (planet_cx + 65, planet_cy + 10)], fill=_rgba((150, 200, 240), alpha // 3))
    for i in range(6):
        ring_a = t * 0.1 + i * math.pi / 3
        ring_x = planet_cx + 70 * math.cos(ring_a)
        ring_y = planet_cy + 15 * math.sin(ring_a)
        draw_circle(draw, int(ring_x), int(ring_y), 3, fill=_rgba((180, 220, 255), alpha // 2))
    rocket_cx = int(W * 0.25)
    rocket_cy = int(H * 0.3 + 50 * math.sin(t * 0.2))
    draw_rounded_rect(draw, rocket_cx - 10, rocket_cy - 40, 20, 60, 6, fill=_rgba((220, 220, 230), alpha))
    draw.polygon([(rocket_cx - 10, rocket_cy + 20), (rocket_cx + 10, rocket_cy + 20), (rocket_cx, rocket_cy + 40)], fill=_rgba((200, 80, 80), alpha))
    draw_rounded_rect(draw, rocket_cx - 14, rocket_cy - 8, 28, 16, 4, fill=_rgba((150, 180, 220), alpha))
    sat_cx = int(W * 0.6 + 30 * math.sin(t * 0.15))
    sat_cy = int(H * 0.15)
    draw_rounded_rect(draw, sat_cx - 15, sat_cy - 8, 30, 16, 4, fill=_rgba((180, 180, 200), alpha))
    for side in [-1, 1]:
        draw.line([(sat_cx + side * 8, sat_cy), (sat_cx + side * 40, sat_cy - 20)], fill=_rgba((150, 150, 160), alpha), width=2)
    for i in range(4):
        a = t * 0.3 + i * 1.6
        sx2 = CX + 300 * math.cos(a)
        sy2 = H // 2 + 200 * math.sin(a)
        color = [(200, 100, 150), (100, 200, 150), (150, 100, 200), (200, 150, 100)][i]
        fill_radial_gradient(draw, int(sx2), int(sy2), 30, (color[0], color[1], color[2], 40), (color[0], color[1], color[2], 0), alpha // 3, 12)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 20)


def compose_abstract_background_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (240, 235, 250), (210, 220, 240), alpha)
    fill_radial_gradient(draw, CX, CY, 400, (255, 240, 200, 30), (200, 220, 240, 0), alpha // 2, 20)
    for i in range(8):
        cx = 100 + i * 230
        cy = 150 + 80 * math.sin(t * 0.1 + i * 0.7)
        r = 30 + 15 * math.sin(t * 0.2 + i * 1.1)
        color = [(200, 100, 150), (100, 150, 200), (150, 200, 100), (200, 180, 100)][i % 4]
        draw_circle(draw, int(cx), int(cy), int(r), fill=_rgba(color, alpha // 3))
    for i in range(6):
        angle = t * 0.05 + i * math.pi / 3
        lx = CX + 350 * math.cos(angle)
        ly = CY + 200 * math.sin(angle)
        lx2 = CX + 450 * math.cos(angle + 0.3)
        ly2 = CY + 250 * math.sin(angle + 0.3)
        draw.line([(int(lx), int(ly)), (int(lx2), int(ly2))], fill=_rgba((180, 160, 200), alpha // 3), width=4)
    for i in range(5):
        sz = 20 + 40 * abs(math.sin(t * 0.15 + i * 1.3))
        sx = 100 + i * 400 + 50 * math.sin(t * 0.08 + i * 2)
        sy = 400 + 80 * math.sin(t * 0.1 + i * 1.7)
        draw_rounded_rect(draw, int(sx), int(sy), int(sz), int(sz), int(sz // 4), fill=_rgba((100 + i * 30, 150 + i * 20, 200 + i * 10), alpha // 3))
    for i in range(20):
        dx = random.randint(0, W)
        dy = random.randint(0, H)
        ds = random.randint(2, 6)
        dc = random.choice([(255, 200, 100), (200, 100, 200), (100, 200, 255)])
        draw_circle(draw, dx, dy, ds, fill=_rgba(dc, random.randint(30, 100)))
    for i in range(4):
        px = CX - 200 + i * 130
        draw.polygon([(px, CY + 100), (px + 40, CY + 100), (px + 20, CY + 50 + 20 * math.sin(t * 0.3 + i))], fill=_rgba((120 + i * 30, 180 + i * 20, 220), alpha // 3))
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 20)


def compose_gym_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (220, 220, 230), (190, 190, 200), alpha)
    draw_ground(draw, t, "floor", H // 2 + 100, alpha)
    mirror_x = 50
    draw_rounded_rect(draw, mirror_x, 60, 200, 500, 6, fill=_rgba((200, 220, 240), alpha), outline=_rgba((150, 150, 160), alpha), width=3)
    for i in range(4):
        draw.line([(mirror_x + 50 + i * 40, 60), (mirror_x + 50 + i * 40, 560)], fill=_rgba((150, 150, 160), alpha), width=1)
    tread_cx = CX + 200
    tread_y = H - 130
    draw_rounded_rect(draw, tread_cx - 60, tread_y, 120, 50, 6, fill=_rgba((80, 80, 90), alpha))
    draw_rounded_rect(draw, tread_cx - 50, tread_y - 10, 100, 10, 3, fill=_rgba((60, 60, 70), alpha))
    for i in range(3):
        draw_rounded_rect(draw, tread_cx - 20 + i * 15, tread_y + 10, 10, 25, 2, fill=_rgba((100, 100, 110), alpha))
    draw_rounded_rect(draw, tread_cx - 5, tread_y - 5, 10, 15, 3, fill=_rgba((200, 80, 80), alpha))
    weight_cx = CX - 200
    weight_y = H - 100
    for i in range(3):
        wx = weight_cx - 40 + i * 40
        draw_rounded_rect(draw, wx, weight_y, 20, 30, 4, fill=_rgba((60, 60, 70), alpha))
        draw_rounded_rect(draw, wx - 5, weight_y - 5, 30, 5, 2, fill=_rgba((80, 80, 90), alpha))
        draw_rounded_rect(draw, wx - 5, weight_y + 30, 30, 5, 2, fill=_rgba((80, 80, 90), alpha))
        draw.line([(wx + 10, weight_y - 5), (wx + 10, weight_y + 35)], fill=_rgba((100, 100, 110), alpha), width=3)
    mat_x = CX - 300
    mat_y = H - 80
    draw_rounded_rect(draw, mat_x, mat_y - 20, 250, 40, 8, fill=_rgba((80, 60, 120), alpha))
    draw_rounded_rect(draw, mat_x + 10, mat_y - 15, 230, 30, 6, fill=_rgba((100, 80, 140), alpha // 2))
    draw_clock(draw, W - 100, 80, 0.6, t, alpha)
    for i in range(3):
        lx = 400 + i * 500
        draw_rounded_rect(draw, lx, 30, 60, 15, 4, fill=_rgba((255, 240, 200), alpha))
    draw_man(draw, CX - 200, H - 40, 1.0, t, alpha, pose="standing")
    draw_woman(draw, CX + 200, H - 40, 1.0, t, alpha, pose="pointing")
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 6)


def compose_hospital_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (230, 235, 240), (210, 215, 220), alpha)
    draw_ground(draw, t, "floor", H // 2 + 100, alpha)
    draw_window(draw, W - 250, 50, 200, 350, t, alpha)
    bed_x = 150
    bed_y = H - 100
    draw_rounded_rect(draw, bed_x, bed_y - 50, 350, 50, 8, fill=_rgba((230, 230, 240), alpha))
    draw_rounded_rect(draw, bed_x + 20, bed_y - 80, 310, 30, 6, fill=_rgba((240, 240, 245), alpha))
    for i in range(2):
        rx = bed_x + 40 + i * 270
        draw_rounded_rect(draw, rx, bed_y - 50, 8, 50, 2, fill=_rgba((150, 150, 160), alpha))
    draw_rounded_rect(draw, bed_x + 360, bed_y - 40, 40, 15, 3, fill=_rgba((120, 120, 130), alpha))
    draw_rounded_rect(draw, bed_x + 360, bed_y - 25, 40, 25, 4, fill=_rgba((150, 150, 160), alpha))
    for i in range(2):
        rx = bed_x + 370 + i * 12
        draw_circle(draw, rx, bed_y - 10, 4, fill=_rgba((200, 80, 80), alpha))
    monitor_cx = CX + 100
    monitor_cy = H - 250
    draw_rounded_rect(draw, monitor_cx - 40, monitor_cy - 30, 80, 60, 5, fill=_rgba((60, 60, 70), alpha))
    draw_rounded_rect(draw, monitor_cx - 30, monitor_cy - 20, 60, 40, 3, fill=_rgba((100, 180, 100), alpha))
    for i in range(3):
        my = monitor_cy - 15 + i * 20
        draw.line([(monitor_cx - 25, my), (monitor_cx + 25, my)], fill=_rgba((150, 220, 150), alpha), width=2)
    draw_rounded_rect(draw, monitor_cx - 10, monitor_cy + 30, 20, 20, 2, fill=_rgba((80, 80, 90), alpha))
    draw.line([(monitor_cx - 30, monitor_cy + 50), (monitor_cx + 30, monitor_cy + 50)], fill=_rgba((80, 80, 90), alpha), width=3)
    chair_cx = bed_x + 400
    draw_chair(draw, chair_cx, H - 80, 0.9, t, alpha, facing_right=True)
    for i in range(3):
        fx = 500 + i * 40
        fy = H - 120
        draw_rounded_rect(draw, fx, fy, 15, 20, 4, fill=_rgba((200, 80, 120), alpha))
        draw.line([(fx + 7, fy), (fx + 7, fy - 15)], fill=_rgba((60, 140, 60), alpha), width=2)
        draw_circle(draw, fx + 7, fy - 18, 4, fill=_rgba((255, 100, 100), alpha))
        draw_circle(draw, fx + 7, fy - 18, 2, fill=_rgba((255, 220, 100), alpha))
    draw_person(draw, bed_x + 400, H - 80, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="reading")
    draw_clock(draw, CX, 80, 0.5, t, alpha)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 6)


def compose_farm_scene(draw, t, alpha=255):
    draw_sky(draw, t, "day", alpha)
    draw_sun(draw, int(W * 0.8), int(H * 0.2), 50, t, alpha)
    draw_clouds(draw, t, alpha, 5)
    draw_mountains_range(draw, t, alpha, (100, 140, 100))
    draw_ground(draw, t, "grass", H // 2 + 80, alpha)
    barn_cx = CX
    barn_y = H // 2 + 80
    draw_rounded_rect(draw, barn_cx - 120, barn_y - 120, 240, 120, 6, fill=_rgba((180, 60, 60), alpha))
    draw.polygon([(barn_cx - 130, barn_y - 120), (barn_cx, barn_y - 180), (barn_cx + 130, barn_y - 120)], fill=_rgba((140, 40, 40), alpha))
    draw_rounded_rect(draw, barn_cx - 25, barn_y - 50, 50, 50, 4, fill=_rgba((80, 50, 30), alpha))
    for i in range(2):
        wx = barn_cx - 80 + i * 130
        draw_rounded_rect(draw, wx, barn_y - 100, 40, 30, 3, fill=_rgba((200, 180, 150), alpha))
        draw.line([(wx + 20, barn_y - 100), (wx + 20, barn_y - 70)], fill=_rgba((100, 80, 60), alpha), width=2)
        draw.line([(wx, barn_y - 85), (wx + 40, barn_y - 85)], fill=_rgba((100, 80, 60), alpha), width=2)
    for i in range(2):
        fx = 150 + i * 1200
        for j in range(8):
            fy = H // 2 + 100 + j * 8
            draw.line([(fx, fy), (fx + 50, fy)], fill=_rgba((120, 100, 70), alpha // 2), width=1)
        draw.line([(fx + 25, H // 2 + 100), (fx + 25, H // 2 + 164)], fill=_rgba((100, 70, 40), alpha), width=2)
    tractor_cx = W - 300
    tractor_cy = H - 80
    draw_rounded_rect(draw, tractor_cx - 40, tractor_cy - 30, 80, 30, 5, fill=_rgba((80, 80, 200), alpha))
    draw_rounded_rect(draw, tractor_cx - 20, tractor_cy - 45, 40, 20, 3, fill=_rgba((60, 60, 180), alpha))
    draw_circle(draw, tractor_cx - 25, tractor_cy, 15, fill=_rgba((40, 40, 40), alpha))
    draw_circle(draw, tractor_cx + 25, tractor_cy, 15, fill=_rgba((40, 40, 40), alpha))
    for i in range(3):
        ax = 80 + i * 120
        draw_circle(draw, ax, H - 40, 8, fill=_rgba((220, 200, 150), alpha))
        draw_circle(draw, ax, H - 30, 6, fill=_rgba((200, 180, 130), alpha))
        draw_circle(draw, ax - 2, H - 32, 3, fill=_rgba((40, 40, 40), alpha))
    windmill_cx = 200
    windmill_cy = H // 2 + 80
    draw_rounded_rect(draw, windmill_cx - 8, windmill_cy - 100, 16, 100, 3, fill=_rgba((180, 180, 190), alpha))
    draw.polygon([(windmill_cx - 20, windmill_cy - 100), (windmill_cx + 20, windmill_cy - 100), (windmill_cx, windmill_cy - 130)], fill=_rgba((180, 180, 190), alpha))
    for i in range(4):
        a = t * 0.3 + i * math.pi / 2
        draw.line([(windmill_cx, windmill_cy - 110), (windmill_cx + 50 * math.cos(a), windmill_cy - 110 + 50 * math.sin(a))], fill=_rgba((200, 200, 210), alpha), width=4)
    draw_trees_row(draw, H // 2 + 80, t, alpha, 3, (0.6, 0.8))
    draw_birds(draw, t, alpha, 4)
    draw_person(draw, 600, H - 40, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="working")
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 6)


def compose_desert_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (255, 200, 150), (255, 180, 130), alpha)
    draw_sun(draw, int(W * 0.5), int(H * 0.15), 65, t, alpha)
    draw_ground(draw, t, "sand", H // 2 + 60, alpha)
    for i in range(6):
        dx = 100 + i * 300
        dh = 30 + 40 * abs(math.sin(i * 1.3))
        dw = 100 + 60 * math.sin(i * 0.7)
        draw.arc([(dx, H // 2 + 80 - dh), (dx + dw, H // 2 + 80 + dh)], 180, 360, fill=_rgba((220, 190, 150), alpha), width=4)
    for i in range(3):
        cx = 300 + i * 600
        s = 0.8 + 0.3 * math.sin(i * 2.1)
        draw_rounded_rect(draw, int(cx - 10 * s), int(H - 60 * s), int(20 * s), int(60 * s), 4, fill=_rgba((60, 120, 40), alpha))
        for j in range(3):
            a = -math.pi / 2 + j * math.pi / 3
            lx = cx + 25 * s * math.cos(a)
            ly = H - 60 * s + 25 * s * math.sin(a)
            draw.line([(cx, H - 60 * s), (int(lx), int(ly))], fill=_rgba((60, 120, 40), alpha), width=3)
        draw.line([(cx, H - 60 * s), (cx, H - 100 * s)], fill=_rgba((60, 120, 40), alpha), width=4)
    oasis_cx = CX + 300
    oasis_cy = H - 100
    draw_ellipse(draw, oasis_cx, oasis_cy, 80, 30, fill=_rgba((80, 160, 200), alpha))
    draw_ellipse(draw, oasis_cx, oasis_cy - 3, 65, 22, fill=_rgba((120, 200, 230), alpha // 2))
    skull_cx = CX - 200
    skull_cy = H - 80
    draw_ellipse(draw, skull_cx, skull_cy, 25, 20, fill=_rgba((230, 220, 200), alpha))
    for i in range(2):
        ex = skull_cx - 8 + i * 16
        draw_circle(draw, ex, skull_cy - 2, 4, fill=_rgba((60, 60, 60), alpha))
    draw.polygon([(skull_cx - 6, skull_cy + 5), (skull_cx + 6, skull_cy + 5), (skull_cx, skull_cy + 12)], fill=_rgba((60, 60, 60), alpha))
    draw_line = draw.line
    draw_line([(skull_cx - 15, skull_cy - 20), (skull_cx - 15, skull_cy - 30)], fill=_rgba((230, 220, 200), alpha), width=2)
    draw_line([(skull_cx + 15, skull_cy - 20), (skull_cx + 15, skull_cy - 30)], fill=_rgba((230, 220, 200), alpha), width=2)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 8)


def compose_snow_scene(draw, t, alpha=255):
    fill_gradient_v(draw, 0, 0, W, H, (200, 210, 220), (230, 235, 240), alpha)
    draw_ground(draw, t, "stone", H // 2 + 80, alpha)
    fill_gradient_v(draw, 0, H // 2 + 75, W, H, (240, 245, 250), (230, 235, 240), alpha)
    draw_mountains_range(draw, t, alpha, (180, 190, 200))
    for i in range(4):
        cx = 200 + i * 450
        s = 0.7 + 0.3 * math.sin(i * 1.5)
        draw_pine_tree(draw, cx, H // 2 + 80, s, t, alpha)
        for j in range(3):
            sx = cx - 30 + j * 30 + 10 * math.sin(t * 0.1 + i + j)
            sy = H // 2 + 80 - 30 - j * 40
            draw_ellipse(draw, int(sx), int(sy), 15, 8, fill=_rgba((255, 255, 255), alpha // 2))
    cabin_cx = CX + 250
    cabin_y = H // 2 + 80
    draw_rounded_rect(draw, cabin_cx - 60, cabin_y - 80, 120, 80, 4, fill=_rgba((140, 100, 70), alpha))
    draw.polygon([(cabin_cx - 70, cabin_y - 80), (cabin_cx, cabin_y - 120), (cabin_cx + 70, cabin_y - 80)], fill=_rgba((160, 120, 80), alpha))
    draw_rounded_rect(draw, cabin_cx - 15, cabin_y - 40, 30, 40, 3, fill=_rgba((60, 40, 30), alpha))
    win_w, win_h = 25, 25
    for wx in [cabin_cx - 45, cabin_cx + 20]:
        draw_rounded_rect(draw, wx, cabin_y - 70, win_w, win_h, 3, fill=_rgba((255, 240, 200), alpha))
    chimney_cx = cabin_cx + 40
    chimney_cy = cabin_y - 110
    draw_rounded_rect(draw, chimney_cx - 8, chimney_cy, 16, 40, 3, fill=_rgba((120, 80, 50), alpha))
    for i in range(3):
        sm_x = chimney_cx + 5 * math.sin(t * 0.2 + i * 2)
        sm_y = chimney_cy - 10 - i * 20
        draw_circle(draw, int(sm_x), int(sm_y), 8 + i * 4, fill=_rgba((200, 200, 200), alpha // 3))
    for i in range(40):
        fx = (i * 47 + int(t * 30)) % (W + 20) - 10
        fy = (i * 23 + int(t * 40)) % (H + 20) - 10
        fs = 1 + random.randint(0, 2)
        draw_circle(draw, fx, fy, fs, fill=_rgba((255, 255, 255), random.randint(100, 200)))
    draw_birds(draw, t, alpha, 2)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 10)


def compose_garden_scene(draw, t, alpha=255):
    draw_sky(draw, t, "day", alpha)
    draw_sun(draw, int(W * 0.2), int(H * 0.2), 45, t, alpha)
    draw_clouds(draw, t, alpha, 4)
    draw_ground(draw, t, "grass", H // 2 + 80, alpha)
    fountain_cx = CX
    fountain_cy = H - 100
    draw_ellipse(draw, fountain_cx, fountain_cy, 100, 35, fill=_rgba((150, 190, 220), alpha))
    draw_ellipse(draw, fountain_cx, fountain_cy - 5, 85, 28, fill=_rgba((180, 215, 240), alpha // 2))
    draw_rounded_rect(draw, fountain_cx - 15, fountain_cy - 40, 30, 40, 8, fill=_rgba((180, 180, 190), alpha))
    for i in range(4):
        a = t * 0.4 + i * math.pi / 2
        fx = fountain_cx + 25 * math.cos(a)
        fy = fountain_cy - 30 + 20 * math.sin(t * 0.2 + i)
        draw_circle(draw, int(fx), int(fy), 3, fill=_rgba((200, 230, 255), alpha))
        draw.line([(int(fountain_cx + 10 * math.cos(a)), int(fountain_cy - 30)), (int(fx), int(fy))], fill=_rgba((180, 220, 255), alpha // 2), width=2)
    bench_cx = CX - 250
    draw_rounded_rect(draw, bench_cx - 40, H - 100, 80, 12, 4, fill=_rgba((120, 80, 50), alpha))
    draw_rounded_rect(draw, bench_cx - 40, H - 118, 80, 12, 4, fill=_rgba((140, 100, 60), alpha))
    draw.line([(bench_cx - 30, H - 106), (bench_cx - 30, H - 60)], fill=_rgba((100, 70, 40), alpha), width=3)
    draw.line([(bench_cx + 30, H - 106), (bench_cx + 30, H - 60)], fill=_rgba((100, 70, 40), alpha), width=3)
    for i in range(2):
        hx = 80 + i * (W - 160)
        for _ in range(10):
            rx = hx + random.randint(-10, 10)
            ry = H // 2 + 80 + random.randint(0, 200)
            draw_rounded_rect(draw, rx, ry, 4, 30 + random.randint(0, 40), 2, fill=_rgba((60 + random.randint(0, 30), 120 + random.randint(0, 40), 50), alpha // 2))
    draw_flowers_row(draw, H - 20, t, alpha, 12)
    for i in range(8):
        fx = 100 + i * 220
        draw_flower(draw, fx, H - 20, 0.8 + 0.4 * math.sin(i * 1.7), t + i * 0.3, alpha)
    for i in range(3):
        bx = CX + 100 + i * 80
        by = H // 2 + 80 + 40 * math.sin(i * 1.3)
        sx = 3 + 2 * math.sin(t * 0.5 + i * 2)
        sy = 2 + 1.5 * math.cos(t * 0.7 + i * 1.5)
        draw_ellipse(draw, int(bx), int(by), int(sx), int(sy), fill=_rgba((255, 100 + i * 40, 200), alpha))
        draw_ellipse(draw, int(bx - 2), int(by - 2), int(sx * 0.5), int(sy * 0.5), fill=_rgba((255, 200 + i * 20, 220), alpha))
    draw_person(draw, 600, H - 40, 0.9, t, alpha, shirt_color=(66, 133, 244), pose="reading")
    draw_person(draw, 1400, H - 40, 0.9, t, alpha, shirt_color=(220, 100, 120), pose="pointing")
    draw_birds(draw, t, alpha, 4)
    draw_sparkles(draw, t, (0, 0, W, H), alpha, 10)


# ─── JAPANESE ROOM ─────────────────────────────────────────────────────────────

def compose_japanese_room_scene(draw, t, alpha=255, rng=None):
    if rng is None:
        rng = seeded("japanese_room")
    c = _rgba
    # Tatami floor
    for row in range(8):
        ty = H - 60 - row * 25
        for col in range(6):
            tx = 60 + col * 300 + (row % 2) * 150
            draw.rectangle([tx, ty - 22, tx + 140, ty], fill=c((200, 180, 140), alpha), outline=c((160, 140, 100), alpha))
            draw.line([(tx + 70, ty - 22), (tx + 70, ty)], fill=c((180, 160, 120), alpha), width=1)
    # Shoji (sliding door) background
    for panel in range(4):
        sx = 80 + panel * 240
        draw.rectangle([sx, 50, sx + 180, H - 80], fill=c((240, 235, 220, 180), alpha))
        draw.line([(sx + 90, 50), (sx + 90, H - 80)], fill=c((160, 150, 130), alpha), width=1)
        for i in range(6):
            draw.line([(sx, 80 + i * 100), (sx + 180, 80 + i * 100)], fill=c((160, 150, 130), alpha), width=1)
    # Window / opening showing garden
    draw.rectangle([400, 100, W - 400, 350], fill=c((200, 230, 200), alpha))
    draw.line([(400, 100), (W - 400, 100), (W - 400, 350), (400, 350), (400, 100)], fill=c((120, 80, 50), alpha), width=6)
    # Garden view through window
    for i in range(5):
        bx = 450 + i * 220
        draw_tree(draw, bx, 340, 0.5 + 0.2 * math.sin(i * 0.7), t + i, alpha // 2)
    # Low table (chabudai)
    draw_rounded_rect(draw, CX - 120, H - 260, 240, 8, 4, fill=c((120, 80, 50), alpha))
    draw_rounded_rect(draw, CX - 110, H - 270, 220, 12, 4, fill=c((160, 120, 80), alpha))
    # Cushion (zabuton) left
    draw_ellipse(draw, CX - 200, H - 200, 60, 40, fill=c((180, 50, 50), alpha))
    draw_ellipse(draw, CX - 200, H - 190, 50, 30, fill=c((200, 70, 70), alpha))
    # Cushion right
    draw_ellipse(draw, CX + 200, H - 200, 60, 40, fill=c((50, 80, 180), alpha))
    draw_ellipse(draw, CX + 200, H - 190, 50, 30, fill=c((70, 100, 200), alpha))
    # Tea set on table
    draw_ellipse(draw, CX - 40, H - 280, 25, 18, fill=c((220, 200, 180), alpha))
    draw_ellipse(draw, CX + 30, H - 280, 20, 15, fill=c((220, 200, 180), alpha))
    draw_ellipse(draw, CX - 10, H - 290, 12, 8, fill=c((60, 140, 60), alpha))  # matcha
    # Bonsai on side
    bonsai_x = CX - 280
    draw_ellipse(draw, bonsai_x, H - 200, 35, 18, fill=c((80, 60, 40), alpha))
    for i in range(6):
        bx = bonsai_x + rng.randint(-20, 20)
        by = H - 210 - rng.randint(0, 30)
        draw_ellipse(draw, bx, by, 12, 8, fill=c((40 + rng.randint(0, 40), 120 + rng.randint(0, 40), 50), alpha))
    # Scroll on wall
    draw_rounded_rect(draw, CX - 30, 60, 60, 40, 4, fill=c((220, 200, 180), alpha))
    draw_rounded_rect(draw, CX - 20, 65, 40, 30, 2, fill=c((180, 160, 130), alpha))
    draw.line([(CX, 60), (CX, 100)], fill=c((60, 40, 20), alpha), width=2)
    # Character meditating at table
    draw_person(draw, CX, H - 160, 1.0, t, alpha, shirt_color=(200, 180, 160), pose="meditating")
    draw_leaves_falling(draw, t, alpha, 8)


# ─── SUNSET ────────────────────────────────────────────────────────────────────

def compose_sunset_scene(draw, t, alpha=255, rng=None):
    if rng is None:
        rng = seeded("sunset")
    c = _rgba
    # Sky gradient
    for i in range(H // 2 + 50):
        y = H // 2 + 50 - i
        ratio = i / (H // 2 + 50)
        sky_c = (
            int(255 - 100 * ratio),
            int(200 - 180 * ratio),
            int(150 - 140 * ratio),
        )
        draw.line([(0, y), (W, y)], fill=c(sky_c, alpha))
    # Sun
    sun_y = H // 2 - 50 + 20 * math.sin(t * 0.3)
    draw_ellipse(draw, CX - 60, int(sun_y - 60), 120, 120, fill=c((255, 220, 100), alpha))
    draw_ellipse(draw, CX - 50, int(sun_y - 50), 100, 100, fill=c((255, 200, 80), alpha))
    draw_ellipse(draw, CX - 40, int(sun_y - 40), 80, 80, fill=c((255, 180, 60), alpha))
    # Sun reflection rays
    for i in range(8):
        angle = i * math.pi / 4 + t * 0.1
        for dist in (80, 120, 160):
            rx = int(CX + math.cos(angle) * dist)
            ry = int(sun_y + math.sin(angle) * dist)
            draw_ellipse(draw, rx - 2, ry - 2, 4, 4, fill=c((255, 200, 100, 150), alpha))
    # Clouds with sunset colors
    for i in range(6):
        cloud_x = (i * 400 + int(t * 20 * (0.5 + i * 0.1))) % (W + 300) - 150
        cloud_y = 100 + 40 * math.sin(i * 1.1 + t * 0.05)
        draw_cloud(draw, cloud_x, int(cloud_y), 1.0 + 0.5 * math.sin(i * 0.7), t,
                   alpha, fill_color=(255, 180 + i * 10, 120 + i * 20))
    # Silhouetted mountain range
    for i in range(W):
        m_h = H // 2 + 80 + 60 * math.sin(i * 0.003) + 40 * math.sin(i * 0.007)
        for j in range(4):
            m_h += 20 * math.sin(i * 0.015 + j * 2)
        draw.line([(i, int(m_h)), (i + 1, int(m_h + 30 * math.sin(i * 0.005 + 0.5)))],
                  fill=c((20, 15, 40), alpha), width=3)
    # Ground/silhouette
    for i in range(W):
        ground_h = H - 30 + 10 * math.sin(i * 0.01) + 15 * math.sin(i * 0.02)
        draw.line([(i, int(ground_h)), (i, H)], fill=c((10, 10, 25), alpha), width=2)
    # Silhouette tree
    for i in range(8):
        tx = 100 + i * 250 + int(50 * math.sin(i * 1.3))
        draw_pine_tree(draw, tx, H - 60, 0.8 + 0.3 * math.sin(i * 0.9), t, alpha, trunk_color=(10, 10, 25), leaf_color=(10, 10, 25))
    # Silhouette bird
    draw_birds(draw, t, alpha, 5)
    # Light rays
    draw_light_rays(draw, t, alpha, 8)


# ─── TECHNOLOGY GRID ────────────────────────────────────────────────────────────

def compose_technology_grid_scene(draw, t, alpha=255, rng=None):
    if rng is None:
        rng = seeded("tech_grid")
    c = _rgba
    # Dark background
    for i in range(H):
        ratio = i / H
        dark_val = int(5 + 15 * ratio)
        draw.line([(0, i), (W, i)], fill=c((dark_val, dark_val, dark_val + 5), alpha))
    # Grid lines
    grid_spacing = 80
    for x in range(0, W + grid_spacing, grid_spacing):
        draw.line([(x, 0), (x, H)], fill=c((0, 255, 180, 30), alpha), width=1)
    for y in range(0, H + grid_spacing, grid_spacing):
        draw.line([(0, y), (W, y)], fill=c((0, 255, 180, 30), alpha), width=1)
    # Animated data streams
    for i in range(15):
        sx = rng.randint(0, W)
        sy = (rng.randint(0, H) + int(t * 80 * rng.uniform(0.5, 1.5))) % H
        length = rng.randint(20, 80)
        for j in range(length):
            brightness = 255 - int(j * 200 / length)
            draw.line([(sx, (sy + j) % H), (sx + 0, (sy + j) % H)],
                      fill=c((0, brightness, 180 - j * 3), alpha), width=2)
    # Circuit-like nodes
    for i in range(20):
        nx = rng.randint(50, W - 50)
        ny = rng.randint(50, H - 50)
        node_size = 3 + 2 * math.sin(t + i * 0.5)
        draw_circle(draw, nx, ny, int(node_size), fill=c((0, 255, 220, 200), alpha))
        # Connection lines
        for j in range(rng.randint(1, 3)):
            ox = rng.randint(50, W - 50)
            oy = rng.randint(50, H - 50)
            draw.line([(nx, ny), (ox, oy)], fill=c((0, 200, 255, 60 + i * 5), alpha), width=1)
    # Central hologram-like projection
    cx, cy = CX, H // 3
    for ring in range(6):
        radius = 40 + ring * 25
        pulse = 1.0 + 0.2 * math.sin(t * 2 + ring * 0.8)
        draw_ellipse(draw, cx - int(radius * pulse), cy - int(radius * pulse * 0.4),
                     int(radius * 2 * pulse), int(radius * 2 * pulse * 0.4),
                     outline=c((0, 200 + ring * 10, 255 - ring * 20, 150 - ring * 20), alpha), width=2)
    # Floating data points
    for i in range(8):
        fx = CX + 120 * math.cos(t * 0.5 + i * math.pi / 4)
        fy = H // 3 + 60 * math.sin(t * 0.7 + i * math.pi / 3)
        draw_circle(draw, int(fx), int(fy), 3, fill=c((255, 100 + i * 20, 50), alpha))


# ─── FINANCIAL DASHBOARD ─────────────────────────────────────────────────────────

def compose_financial_dashboard_scene(draw, t, alpha=255, rng=None):
    if rng is None:
        rng = seeded("fin_dash")
    c = _rgba
    # Dark professional background
    for i in range(H):
        ratio = i / H
        draw.line([(0, i), (W, i)], fill=c((12 + int(8 * ratio), 15 + int(10 * ratio), 25 + int(12 * ratio)), alpha))
    # Main monitor frame
    draw_rounded_rect(draw, 60, 40, W - 120, H - 120, 12, fill=c((20, 22, 35), alpha))
    draw_rounded_rect(draw, 70, 48, W - 140, H - 136, 8, fill=c((28, 30, 45), alpha))
    # Title bar
    draw_rounded_rect(draw, 70, 48, W - 140, 40, 8, fill=c((35, 38, 55), alpha))
    draw_circle(draw, 95, 68, 6, fill=(255, 80, 80))
    draw_circle(draw, 110, 68, 6, fill=(255, 200, 50))
    draw_circle(draw, 125, 68, 6, fill=(80, 220, 80))
    # Chart area
    chart_left, chart_top, chart_w, chart_h = 120, 130, W - 350, 350
    draw_rounded_rect(draw, chart_left, chart_top, chart_w, chart_h, 6, fill=c((35, 38, 55), alpha))
    # Grid lines
    for i in range(5):
        gy = chart_top + 20 + i * (chart_h - 40) // 4
        draw.line([(chart_left + 20, gy), (chart_left + chart_w - 20, gy)],
                  fill=c((60, 65, 85), alpha), width=1)
    # Animated candlestick-like bars
    for i in range(20):
        bx = chart_left + 30 + i * ((chart_w - 60) // 20)
        bar_h = rng.randint(20, 200) * (0.8 + 0.4 * math.sin(t * 0.2 + i * 0.7))
        bar_y = chart_top + chart_h - 40 - bar_h
        is_green = (i + int(t * 2)) % 3 != 0
        bar_color = (50, 220, 100) if is_green else (220, 60, 60)
        draw.rectangle([bx, bar_y, bx + 12, chart_top + chart_h - 40], fill=c(bar_color, alpha))
    # Line chart overlay
    for i in range(chart_w - 80):
        x1 = chart_left + 40 + i
        y1 = chart_top + chart_h - 60 - 80 * math.sin(i * 0.03 + t * 0.5)
        if i > 0:
            draw.line([(x1 - 1, y1_prev), (x1, y1)], fill=c((0, 200, 255, 200), alpha), width=2)
        y1_prev = y1
    # Side panel with numbers
    side_x = W - 280
    draw_rounded_rect(draw, side_x, 130, 240, 160, 6, fill=c((35, 38, 55), alpha))
    for i in range(4):
        label_y = 155 + i * 35
        val = 100 + 200 * math.sin(t * 0.1 + i * 1.5)
        draw.text((side_x + 15, label_y), f"METRIC {i + 1}", fill=c((150, 155, 180), alpha), font_size=11)
        draw.text((side_x + 150, label_y), f"${val:.1f}", fill=c((0, 200, 255), alpha), font_size=13)
    # Bottom panel
    draw_rounded_rect(draw, 120, 520, W - 340, 60, 6, fill=c((35, 38, 55), alpha))
    for i in range(5):
        nx = 170 + i * 200
        val = 50 + 30 * math.sin(t * 0.3 + i * 0.9)
        draw_circle(draw, nx, 545, 5, fill=c((50 + i * 40, 200 - i * 20, 100), alpha))
        draw.text((nx + 12, 536), f"DATA {i + 1}: {val:.1f}", fill=c((180, 185, 210), alpha), font_size=11)
    # Keyboard in foreground
    kb_y = H - 80
    draw_rounded_rect(draw, CX - 250, kb_y, 500, 55, 6, fill=c((25, 28, 42), alpha))
    for row in range(4):
        for col in range(12):
            kx = CX - 220 + col * 38 + row * 10
            ky = kb_y + 8 + row * 12
            pressed = abs(math.sin(t * 3 + row * 2 + col * 1.5)) > 0.8
            glow = 200 if pressed else 60
            draw_rounded_rect(draw, kx, ky, 30, 10, 2, fill=c((glow, glow, glow + 20), alpha))

SCENE_COMPOSERS = {
    "buku": compose_study_scene,
    "book": compose_study_scene,
    "read": compose_study_scene,
    "reading": compose_study_scene,
    "membaca": compose_study_scene,
    "baca": compose_study_scene,
    "bacaan": compose_study_scene,
    "pustaka": compose_library_scene,
    "library": compose_library_scene,
    "perpustakaan": compose_library_scene,
    "belajar": compose_study_scene,
    "learn": compose_study_scene,
    "study": compose_study_scene,
    "school": compose_study_scene,
    "sekolah": compose_library_scene,
    "kelas": compose_study_scene,

    "alam": compose_nature_scene,
    "nature": compose_nature_scene,
    "hutan": compose_nature_scene,
    "forest": compose_nature_scene,
    "pohon": compose_nature_scene,
    "tree": compose_nature_scene,
    "gunung": compose_nature_scene,
    "mountain": compose_nature_scene,
    "sungai": compose_nature_scene,
    "river": compose_nature_scene,
    "lingkungan": compose_nature_scene,
    "environment": compose_nature_scene,
    "pemandangan": compose_nature_scene,
    "scenery": compose_nature_scene,
    "landscape": compose_nature_scene,
    "taman": compose_nature_scene,
    "garden": compose_nature_scene,
    "laut": compose_nature_scene,
    "sea": compose_nature_scene,
    "pantai": compose_nature_scene,
    "beach": compose_nature_scene,
    "sunrise": compose_nature_scene,
    "sunset": compose_nature_scene,

    "tumbuh": compose_growth_scene,
    "growth": compose_growth_scene,
    "grow": compose_growth_scene,
    "bertumbuh": compose_growth_scene,
    "berkembang": compose_growth_scene,
    "develop": compose_growth_scene,
    "tanaman": compose_growth_scene,
    "plant": compose_growth_scene,
    "seed": compose_growth_scene,
    "bibit": compose_growth_scene,
    "mekar": compose_growth_scene,
    "bloom": compose_growth_scene,
    "subur": compose_growth_scene,
    "fertile": compose_growth_scene,
    "hasil": compose_growth_scene,
    "harvest": compose_growth_scene,

    "orang": compose_people_scene,
    "people": compose_people_scene,
    "person": compose_people_scene,
    "manusia": compose_people_scene,
    "human": compose_people_scene,
    "sosial": compose_people_scene,
    "social": compose_people_scene,
    "hubungan": compose_people_scene,
    "relationship": compose_people_scene,
    "komunitas": compose_people_scene,
    "community": compose_people_scene,
    "keluarga": compose_people_scene,
    "family": compose_people_scene,
    "teman": compose_people_scene,
    "friend": compose_people_scene,
    "team": compose_people_scene,
    "tim": compose_people_scene,
    "collaboration": compose_people_scene,
    "kolaborasi": compose_people_scene,
    "diskusi": compose_cafe_scene,
    "discussion": compose_cafe_scene,
    "ngobrol": compose_cafe_scene,
    "chat": compose_cafe_scene,
    "meeting": compose_cafe_scene,
    "rapat": compose_office_scene,

    "tujuan": compose_success_scene,
    "goal": compose_success_scene,
    "target": compose_success_scene,
    "sukses": compose_success_scene,
    "success": compose_success_scene,
    "prestasi": compose_success_scene,
    "achievement": compose_success_scene,
    "bintang": compose_success_scene,
    "star": compose_success_scene,
    "juara": compose_success_scene,
    "menang": compose_success_scene,
    "win": compose_success_scene,
    "mimpi": compose_success_scene,
    "dream": compose_success_scene,
    "ambisi": compose_success_scene,
    "ambition": compose_success_scene,
    "cita-cita": compose_success_scene,
    "aspiration": compose_success_scene,

    "pikiran": compose_brain_scene,
    "otak": compose_brain_scene,
    "brain": compose_brain_scene,
    "mind": compose_brain_scene,
    "berpikir": compose_brain_scene,
    "think": compose_brain_scene,
    "pahami": compose_brain_scene,
    "understand": compose_brain_scene,
    "ilmu": compose_brain_scene,
    "pengetahuan": compose_brain_scene,
    "knowledge": compose_brain_scene,
    "cerdas": compose_brain_scene,
    "smart": compose_brain_scene,
    "kreatif": compose_brain_scene,
    "creative": compose_brain_scene,
    "imajinasi": compose_brain_scene,
    "imagination": compose_brain_scene,
    "analisis": compose_brain_scene,
    "analysis": compose_brain_scene,
    "strategi": compose_brain_scene,
    "rencana": compose_brain_scene,
    "plan": compose_brain_scene,

    "rutin": compose_routine_scene,
    "routine": compose_routine_scene,
    "kebiasaan": compose_routine_scene,
    "habit": compose_routine_scene,
    "jadwal": compose_routine_scene,
    "schedule": compose_routine_scene,
    "waktu": compose_routine_scene,
    "time": compose_routine_scene,
    "disiplin": compose_routine_scene,
    "discipline": compose_routine_scene,
    "teratur": compose_routine_scene,
    "konsisten": compose_routine_scene,
    "consistency": compose_routine_scene,
    "daily": compose_routine_scene,
    "harian": compose_routine_scene,

    "cahaya": compose_light_scene,
    "light": compose_light_scene,
    "inspirasi": compose_light_scene,
    "inspiration": compose_light_scene,
    "idea": compose_light_scene,
    "ide": compose_light_scene,
    "lampu": compose_light_scene,
    "lamp": compose_light_scene,
    "terang": compose_light_scene,
    "bright": compose_light_scene,
    "visi": compose_light_scene,
    "vision": compose_light_scene,
    "pencerahan": compose_light_scene,
    "enlightenment": compose_light_scene,

    "uang": compose_money_scene,
    "money": compose_money_scene,
    "bisnis": compose_money_scene,
    "business": compose_money_scene,
    "keuangan": compose_money_scene,
    "finance": compose_money_scene,
    "investasi": compose_money_scene,
    "investment": compose_money_scene,
    "kaya": compose_money_scene,
    "rich": compose_money_scene,
    "karir": compose_money_scene,
    "career": compose_money_scene,
    "ekonomi": compose_money_scene,
    "economy": compose_money_scene,
    "tabungan": compose_money_scene,
    "saving": compose_money_scene,
    "savings": compose_money_scene,
    "profit": compose_money_scene,
    "untung": compose_money_scene,
    "gaji": compose_money_scene,
    "salary": compose_money_scene,
    "pendapatan": compose_money_scene,
    "income": compose_money_scene,

    "cinta": compose_heart_scene,
    "love": compose_heart_scene,
    "hati": compose_heart_scene,
    "heart": compose_heart_scene,
    "emosi": compose_heart_scene,
    "emotion": compose_heart_scene,
    "semangat": compose_heart_scene,
    "spirit": compose_heart_scene,
    "motivasi": compose_heart_scene,
    "motivation": compose_heart_scene,
    "passion": compose_heart_scene,
    "gairah": compose_heart_scene,
    "bahagia": compose_heart_scene,
    "happy": compose_heart_scene,
    "kebahagiaan": compose_heart_scene,
    "indah": compose_heart_scene,
    "beautiful": compose_heart_scene,
    "syukur": compose_heart_scene,
    "grateful": compose_heart_scene,

    "kantor": compose_office_scene,
    "office": compose_office_scene,
    "kerja": compose_office_scene,
    "work": compose_office_scene,
    "pekerjaan": compose_office_scene,
    "profesional": compose_office_scene,
    "produktivitas": compose_office_scene,
    "productivity": compose_office_scene,

    "kafe": compose_cafe_scene,
    "cafe": compose_cafe_scene,
    "kopi": compose_cafe_scene,
    "coffee": compose_cafe_scene,
    "ngopi": compose_cafe_scene,

    "city": compose_city_scene,
    "kota": compose_city_scene,
    "urban": compose_city_scene,
    "skyscraper": compose_city_scene,
    "downtown": compose_city_scene,

    "classroom": compose_classroom_scene,
    "kelas": compose_classroom_scene,
    "school": compose_classroom_scene,
    "student": compose_classroom_scene,
    "teacher": compose_classroom_scene,
    "lesson": compose_classroom_scene,

    "river": compose_river_scene,
    "sungai": compose_river_scene,
    "stream": compose_river_scene,
    "boat": compose_river_scene,
    "bridge": compose_river_scene,

    "beach": compose_beach_scene,
    "pantai": compose_beach_scene,
    "ocean": compose_beach_scene,
    "sea": compose_beach_scene,
    "wave": compose_beach_scene,
    "coast": compose_beach_scene,
    "shore": compose_beach_scene,

    "temple": compose_temple_scene,
    "candi": compose_temple_scene,
    "shrine": compose_temple_scene,
    "spiritual": compose_temple_scene,
    "meditation": compose_temple_scene,
    "pagoda": compose_temple_scene,

    "village": compose_traditional_village_scene,
    "desa": compose_traditional_village_scene,
    "traditional village": compose_traditional_village_scene,
    "kampung": compose_traditional_village_scene,
    "countryside": compose_traditional_village_scene,

    "modern house": compose_modern_house_scene,
    "rumah modern": compose_modern_house_scene,
    "home": compose_modern_house_scene,
    "house": compose_modern_house_scene,

    "bedroom": compose_bedroom_scene,
    "kamar": compose_bedroom_scene,
    "bed": compose_bedroom_scene,

    "workspace": compose_workspace_scene,
    "desk": compose_workspace_scene,
    "monitor": compose_workspace_scene,
    "computer": compose_workspace_scene,
    "focus": compose_workspace_scene,

    "airport": compose_airport_scene,
    "bandara": compose_airport_scene,
    "flight": compose_airport_scene,
    "plane": compose_airport_scene,
    "travel": compose_airport_scene,

    "train station": compose_train_station_scene,
    "station": compose_train_station_scene,
    "stasiun": compose_train_station_scene,
    "railway": compose_train_station_scene,
    "commute": compose_train_station_scene,

    "subway": compose_subway_scene,
    "metro": compose_subway_scene,
    "underground": compose_subway_scene,
    "transit": compose_subway_scene,

    "rooftop": compose_rooftop_scene,
    "atap": compose_rooftop_scene,
    "roof": compose_rooftop_scene,
    "balcony": compose_rooftop_scene,
    "terrace": compose_rooftop_scene,

    "museum": compose_museum_scene,
    "gallery": compose_museum_scene,
    "art": compose_museum_scene,
    "exhibition": compose_museum_scene,

    "laboratory": compose_laboratory_scene,
    "lab": compose_laboratory_scene,
    "science": compose_laboratory_scene,
    "research": compose_laboratory_scene,
    "experiment": compose_laboratory_scene,
    "microscope": compose_laboratory_scene,

    "startup": compose_startup_office_scene,
    "startup office": compose_startup_office_scene,
    "innovation": compose_startup_office_scene,
    "creative office": compose_startup_office_scene,

    "university": compose_university_scene,
    "campus": compose_university_scene,
    "college": compose_university_scene,
    "kampus": compose_university_scene,
    "lecture": compose_university_scene,

    "book store": compose_book_store_scene,
    "bookstore": compose_book_store_scene,
    "toko buku": compose_book_store_scene,
    "bookshelf": compose_book_store_scene,

    "park": compose_park_scene,
    "taman": compose_park_scene,
    "pond": compose_park_scene,
    "recreation": compose_park_scene,

    "street": compose_street_scene,
    "jalan": compose_street_scene,
    "road": compose_street_scene,
    "sidewalk": compose_street_scene,
    "alley": compose_street_scene,

    "night city": compose_night_city_scene,
    "night": compose_night_city_scene,
    "neon": compose_night_city_scene,
    "city lights": compose_night_city_scene,
    "nightlife": compose_night_city_scene,

    "sky": compose_sky_scene,
    "langit": compose_sky_scene,
    "cloud": compose_sky_scene,
    "awan": compose_sky_scene,
    "bird": compose_sky_scene,
    "rainbow": compose_sky_scene,

    "space": compose_space_scene,
    "luar angkasa": compose_space_scene,
    "universe": compose_space_scene,
    "galaxy": compose_space_scene,
    "planet": compose_space_scene,
    "cosmic": compose_space_scene,

    "abstract": compose_abstract_background_scene,
    "geometric": compose_abstract_background_scene,
    "geometris": compose_abstract_background_scene,
    "minimal": compose_abstract_background_scene,

    "gym": compose_gym_scene,
    "fitness": compose_gym_scene,
    "workout": compose_gym_scene,
    "exercise": compose_gym_scene,
    "sport": compose_gym_scene,
    "olahraga": compose_gym_scene,

    "hospital": compose_hospital_scene,
    "rumah sakit": compose_hospital_scene,
    "health": compose_hospital_scene,
    "medical": compose_hospital_scene,
    "doctor": compose_hospital_scene,

    "farm": compose_farm_scene,
    "pertanian": compose_farm_scene,
    "agriculture": compose_farm_scene,
    "barn": compose_farm_scene,
    "field": compose_farm_scene,
    "harvest": compose_farm_scene,

    "desert": compose_desert_scene,
    "gurun": compose_desert_scene,
    "sand": compose_desert_scene,
    "cactus": compose_desert_scene,
    "oasis": compose_desert_scene,
    "arid": compose_desert_scene,

    "snow": compose_snow_scene,
    "salju": compose_snow_scene,
    "winter": compose_snow_scene,
    "cold": compose_snow_scene,
    "ice": compose_snow_scene,

    "garden": compose_garden_scene,
    "kebun": compose_garden_scene,
    "flower": compose_garden_scene,
    "butterfly": compose_garden_scene,

    "japanese room": compose_japanese_room_scene,
    "japanese_room": compose_japanese_room_scene,
    "japan": compose_japanese_room_scene,
    "jepang": compose_japanese_room_scene,
    "tatami": compose_japanese_room_scene,
    "zen": compose_japanese_room_scene,
    "shoji": compose_japanese_room_scene,

    "sunset": compose_sunset_scene,
    "senja": compose_sunset_scene,
    "dusk": compose_sunset_scene,
    "twilight": compose_sunset_scene,
    "golden hour": compose_sunset_scene,
    "senja kala": compose_sunset_scene,
    "matahari terbenam": compose_sunset_scene,

    "technology grid": compose_technology_grid_scene,
    "tech grid": compose_technology_grid_scene,
    "digital": compose_technology_grid_scene,
    "tech": compose_technology_grid_scene,
    "hologram": compose_technology_grid_scene,
    "circuit": compose_technology_grid_scene,

    "financial dashboard": compose_financial_dashboard_scene,
    "dashboard": compose_financial_dashboard_scene,
    "finance": compose_financial_dashboard_scene,
    "stock": compose_financial_dashboard_scene,
    "chart": compose_financial_dashboard_scene,
    "market data": compose_financial_dashboard_scene,
    "trading": compose_financial_dashboard_scene,
    "analytics": compose_financial_dashboard_scene,
}

GENERIC_SCENE = compose_study_scene


_compose_default_scene = compose_study_scene


# ─── TEXT ANALYSIS ─────────────────────────────────────────────────────────────

def analyze_text(text: str) -> list:
    if not text:
        return ["default"]
    text_lower = text.lower()
    matched = []
    for keyword, composer in SCENE_COMPOSERS.items():
        if keyword in text_lower:
            matched.append(keyword)
    return matched if matched else ["default"]


def get_composer_for_text(text: str):
    keywords = analyze_text(text)
    for kw in keywords:
        if kw in SCENE_COMPOSERS:
            return SCENE_COMPOSERS[kw]
    return _compose_default_scene


# ─── PUBLIC API ────────────────────────────────────────────────────────────────

def draw_scene(vis_description: str, t: float, alpha: int = 200, seed: int = 0):
    global _SCENE_SEED
    _SCENE_SEED = seed
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")
    _camera.update(t)

    composer = get_composer_for_text(vis_description)
    composer(draw, t, alpha)

    return img
