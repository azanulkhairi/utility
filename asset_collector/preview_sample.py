"""Pick and play one random asset from each category for visual inspection."""
import json
import random
import subprocess
from pathlib import Path

index = json.loads(Path("assets/metadata/assets_index.json").read_text(encoding="utf-8"))

by_category = {}
for e in index:
    by_category.setdefault(e["category"], []).append(e)

for cat in sorted(by_category):
    entries = by_category[cat]
    valid = [e for e in entries if (Path("assets/downloads") / cat / e["filename"]).exists()]
    if not valid:
        continue
    pick = random.choice(valid)
    fpath = Path("assets/downloads") / cat / pick["filename"]
    print(f"Opening {cat}: {pick['filename']} ({pick.get('keyword','?')})")
    subprocess.run(["start", "", str(fpath.absolute())], shell=True)
