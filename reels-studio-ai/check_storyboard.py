import json

d = json.load(open('output/pipeline_1783588100094_724lr/storyboard.json'))

print(f"Total scenes: {d['metadata']['totalScenes']}")
print(f"Total shots: {d['metadata']['totalShots']}")
print(f"Total duration: {d['metadata']['totalDuration']}s")
print(f"Avg shot duration: {d['metadata']['totalDuration']/d['metadata']['totalShots']:.1f}s")
print()

# Check cameras used
from collections import Counter
cameras = Counter()
purposes = Counter()
sizes = Counter()

for s in d['scenes']:
    for sh in s['shots']:
        cam = sh['camera']['shotType']
        cameras[cam] += 1
        purposes[sh['purpose']] += 1

print("=== CAMERA USAGE (max 2 each) ===")
for cam, count in cameras.most_common():
    ok = '✓' if count <= 2 else '✗'
    print(f"  {ok} {cam}: {count}")

print()
print("=== PURPOSE DISTRIBUTION ===")
for p, count in purposes.most_common():
    print(f"  {p}: {count}")

print()
# Check composition fields
scene = d['scenes'][0]
shot = scene['shots'][0]
comp = shot['camera']['composition']
print("=== SAMPLE COMPOSITION (Shot 1) ===")
for k, v in comp.items():
    print(f"  {k}: {v}")

print()
print("=== SAMPLE PURPOSE & CAMERA ROTATION (Scene 1) ===")
for sh in scene['shots']:
    print(f"  #{sh['shotNumber']:3d} | {sh['purpose']:12s} | {sh['camera']['shotType']:15s} | {sh['duration']}s | {sh['camera']['movement'][:40]}")

print()
# Check pattern interrupt every 25s
last_interrupt = -25
interrupts = []
for s in d['scenes']:
    for sh in s['shots']:
        start = sh['shotNumber'] * 3
        if start >= 25 and start - last_interrupt >= 25:
            cam = sh['camera']['shotType']
            interrupt_types = ['Macro', 'Insert', 'Extreme Close', 'Overhead', 'Reflection', 'Silhouette']
            if cam in interrupt_types:
                interrupts.append(f"  Shot #{sh['shotNumber']} at ~{start}s: {cam} ({sh['purpose']})")
                last_interrupt = start

print(f"\n=== PATTERN INTERRUPTS (every 25s) ===")
if interrupts:
    for i in interrupts:
        print(i)
else:
    print("  None found")

print()
# Check no same camera >2x
overused = [f"{c}={count}" for c, count in cameras.most_common() if count > 2]
print(f"Overused cameras (>2): {overused if overused else 'None ✓'}")
print(f"Unique cameras used: {len(cameras)}/15")
