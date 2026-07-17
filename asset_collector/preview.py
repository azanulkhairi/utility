import json
import random
import subprocess
from pathlib import Path

SAMPLES_PER_CATEGORY = 3

index = json.loads(Path("assets/metadata/assets_index.json").read_text(encoding="utf-8"))

by_category = {}
for e in index:
    by_category.setdefault(e["category"], []).append(e)

for cat in sorted(by_category):
    entries = by_category[cat]
    samples = random.sample(entries, min(SAMPLES_PER_CATEGORY, len(entries)))
    print(f"\n=== {cat} ({len(entries)} assets) ===")
    for s in samples:
        fpath = Path("assets/downloads") / cat / s["filename"]
        exists = "EXISTS" if fpath.exists() else "MISSING"
        kw = s.get("keyword", "?")
        dur = s.get("duration", "?")
        res = s.get("resolution", "?")
        print(f"  {s['filename']}")
        print(f"    keyword: {kw} | duration: {dur}s | resolution: {res} | {exists}")
        print(f"    path: {fpath}")
