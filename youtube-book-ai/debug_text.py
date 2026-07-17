import sys, os
sys.path.insert(0, "D:\\Project\\youtube-book-ai")
os.chdir("D:\\Project\\youtube-book-ai")

from PIL import Image, ImageDraw, ImageFont
import numpy as np

# Test font loading
from renderers.base import _font_bold_path
fp = _font_bold_path()
print(f"Font path: {fp}")

try:
    font = ImageFont.truetype(fp, 56)
    print(f"Font loaded: {font}")
    bbox = font.getbbox("BAB 1")
    print(f"BBox for 'BAB 1': {bbox}")
    tw = bbox[2] - bbox[0] if bbox else 0
    th = bbox[3] - bbox[1] if bbox else 56
    print(f"Text size: {tw}x{th}")
except Exception as e:
    print(f"Font error: {e}")
    font = ImageFont.load_default()
    print(f"Default font: {font}")

# Test rendering
img = Image.new("RGBA", (1920, 1080), (0, 0, 0, 0))
draw = ImageDraw.Draw(img, "RGBA")
x = (1920 - tw) // 2
draw.text((x, 50), "BAB 1", fill=(255, 200, 50, 255), font=font)
draw.text((x, 120), "Atomic Habits - Cara", fill=(255, 255, 255, 255), font=font)
draw.text((x, 190), "Membangun Kebiasaan Baik", fill=(255, 255, 255, 255), font=font)

out = "debug_text.png"
img.save(out)
print(f"Saved: {out}")

# Verify saved image
img2 = Image.open(out)
arr = np.array(img2)
has_content = np.any(arr[:, :, :3] > 10)
has_bright = np.any(arr[:, :, :3] > 200)
print(f"Has content: {has_content}, Has bright: {has_bright}")

# Count non-zero pixels
non_zero = np.sum(arr[:, :, :3] > 0) / 3
total = 1920 * 1080
print(f"Non-zero pixels: {non_zero}/{total} ({non_zero/total*100:.2f}%)")

os.remove(out)
