from PIL import Image
import numpy as np

img = Image.open("preview_v2/frame_check.png")
arr = np.array(img)
h, w, _ = arr.shape

print(f"Image: {w}x{h}")
print()

# Scan rows in the title region (0-378) for bright text pixels
print("=== Title Region (Y=0 to 378) ===")
prev_had_text = False
for y in range(0, 378):
    row = arr[y]
    # Count pixels that are bright white-ish (text)
    bright = np.sum(np.all(row > 200, axis=1))
    if bright > 20:
        if not prev_had_text:
            print(f"  Text starts at Y={y}")
        prev_had_text = True
    else:
        if prev_had_text:
            print(f"  Text ends at Y={y-1}")
        prev_had_text = False
if prev_had_text:
    print(f"  Text ends at Y={377}")

# Check bottom area brightness
print()
print("=== Bottom Region Brightness ===")
for y in range(700, h, 20):
    row = arr[y]
    avg = np.mean(row)
    print(f"  Y={y}: avg brightness={avg:.0f}")

# Check specific Y positions for text
print()
print("=== Content at Specific Y ===")
for y in [50, 60, 110, 130, 150, 170, 200, 220, 250, 270, 280, 300]:
    row = arr[y]
    avg = np.mean(row)
    bright = np.sum(np.all(row > 180, axis=1))
    center_px = row[w//2]
    print(f"  Y={y}: avg={avg:.0f}, bright_px={bright}, center=({center_px[0]},{center_px[1]},{center_px[2]})")
