#!/usr/bin/env python3
"""
Reels Studio AI — Thumbnail Renderer (Facebook Reels Optimized)
Renders thumbnail PNG from the JSON spec produced by ThumbnailEngine.
Default resolution: 1080x1920 (9:16 vertical for Reels)
"""

import json
import sys
import os
from PIL import Image, ImageDraw, ImageFont
import math


def hex_to_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def lerp_color(c1, c2, t):
    return tuple(int(a + (b - a) * t) for a, b in zip(c1, c2))


def draw_gradient(draw, x, y, w, h, start_color, end_color, direction="diagonal"):
    start_rgb = hex_to_rgb(start_color)
    end_rgb = hex_to_rgb(end_color)
    for px in range(x, x + w):
        for py in range(y, y + h):
            if direction == "horizontal":
                t = (px - x) / w
            elif direction == "vertical":
                t = (py - y) / h
            else:
                dx = (px - x) / w
                dy = (py - y) / h
                t = (dx + dy) / 2
            t = max(0, min(1, t))
            color = lerp_color(start_rgb, end_rgb, t)
            draw.point((px, py), fill=color)


def draw_rounded_rect(draw, x, y, w, h, color, radius=0, opacity=1.0):
    rgb = hex_to_rgb(color)
    if opacity < 1.0:
        rgb = tuple(int(c * opacity) for c in rgb)
    if radius > 0:
        draw.rounded_rectangle([x, y, x + w, y + h], radius=radius, fill=rgb)
    else:
        draw.rectangle([x, y, x + w, y + h], fill=rgb)


def draw_circle(draw, cx, cy, radius, color, opacity=1.0):
    rgb = hex_to_rgb(color)
    if opacity < 1.0:
        rgb = tuple(int(c * opacity) for c in rgb)
    draw.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=rgb)


def find_font(size, bold=False):
    candidates = [
        "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/ARIALBD.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ]
    for c in candidates:
        if os.path.exists(c):
            try:
                return ImageFont.truetype(c, size)
            except Exception:
                continue
    return ImageFont.load_default()


def render_thumbnail(spec_path, output_path):
    with open(spec_path, "r", encoding="utf-8") as f:
        spec = json.load(f)

    w, h = spec["width"], spec["height"]
    img = Image.new("RGB", (w, h), color=hex_to_rgb(spec["backgroundColor"]))
    draw = ImageDraw.Draw(img)

    sorted_elements = sorted(spec["elements"], key=lambda e: e["zIndex"])

    for elem in sorted_elements:
        pos = elem["position"]
        props = elem["properties"]
        etype = elem["type"]

        if etype == "gradient":
            bg = spec.get("backgroundGradient", {})
            draw_gradient(
                draw, pos["x"], pos["y"], pos["width"], pos["height"],
                bg.get("startColor", props.get("startColor", "#000")),
                bg.get("endColor", props.get("endColor", "#fff")),
                bg.get("direction", props.get("direction", "diagonal"))
            )

        elif etype == "shape":
            shape = props.get("shapeType", "rectangle")
            color = props.get("fillColor", "#FFF")
            opacity = props.get("opacity", 1.0)
            if shape == "circle":
                cx = pos["x"] + pos["width"] // 2
                cy = pos["y"] + pos["height"] // 2
                radius = min(pos["width"], pos["height"]) // 2
                draw_circle(draw, cx, cy, radius, color, opacity)
            else:
                radius = props.get("borderRadius", 0)
                if opacity < 1.0:
                    rgb = hex_to_rgb(color)
                    rgb = tuple(int(c * opacity) for c in rgb)
                    color_rgb = rgb
                else:
                    color_rgb = hex_to_rgb(color)
                draw_rounded_rect(draw, pos["x"], pos["y"], pos["width"], pos["height"], f"#{color_rgb[0]:02x}{color_rgb[1]:02x}{color_rgb[2]:02x}", radius)

        elif etype == "text":
            text = props.get("text", "")
            if not text:
                continue
            font_size = props.get("fontSize", 36)
            font = find_font(font_size, bold=props.get("fontWeight", "") == "bold")
            color = hex_to_rgb(props.get("color", "#FFF"))
            align = props.get("textAlign", "left")

            # Background padding
            bg_padding = props.get("backgroundPadding", None)
            if bg_padding:
                parts = [p.replace('px', '') for p in bg_padding.split()]
                px_h = int(parts[0])
                px_w = int(parts[1]) if len(parts) > 1 else px_h
                bg_color = hex_to_rgb(props.get("backgroundColor", "#000"))
                bbox = draw.textbbox((0, 0), text, font=font)
                tw = bbox[2] - bbox[0]
                th = bbox[3] - bbox[1]
                bx = pos["x"] - px_w
                by = pos["y"] - px_h
                draw_rounded_rect(draw, bx, by, tw + px_w * 2, th + px_h * 2, f"#{bg_color[0]:02x}{bg_color[1]:02x}{bg_color[2]:02x}", props.get("borderRadius", 8))

            # Text shadow
            shadow = props.get("textShadow", None)
            if shadow:
                shadow_color = (0, 0, 0)
                offset = 4
                draw.text((pos["x"] + offset, pos["y"] + offset), text, font=font, fill=shadow_color, align=align)

            draw.text((pos["x"], pos["y"]), text, font=font, fill=color, align=align)

    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    img.save(output_path, "PNG")
    print(f"[Thumbnail] Rendered: {output_path} ({w}x{h})", flush=True)


def main():
    if len(sys.argv) < 3:
        print("Usage: python thumbnail_renderer.py <spec.json> <output.png>")
        sys.exit(1)
    render_thumbnail(sys.argv[1], sys.argv[2])


if __name__ == "__main__":
    main()
