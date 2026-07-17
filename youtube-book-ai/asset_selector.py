import json
import random
from pathlib import Path


STOCK_VIDEOS_DIR = Path(__file__).parent / "assets" / "stock_videos"
RECENT_LIMIT = 4


class AssetSelector:
    def __init__(self):
        self._index = []
        self._recent_paths = []
        self._build_index()

    def _build_index(self):
        if not STOCK_VIDEOS_DIR.exists():
            return
        index_file = STOCK_VIDEOS_DIR / "index.json"
        if index_file.exists():
            try:
                data = json.loads(index_file.read_text(encoding="utf-8"))
                for entry in data:
                    filepath = STOCK_VIDEOS_DIR / entry["file"]
                    if filepath.exists():
                        self._index.append({
                            "path": str(filepath),
                            "tags": [t.lower() for t in entry.get("tags", [])],
                        })
            except (json.JSONDecodeError, KeyError):
                pass

        if not self._index:
            for f in sorted(STOCK_VIDEOS_DIR.iterdir()):
                if f.suffix.lower() in (".mp4", ".mov", ".avi", ".webm") and f.name != "index.json":
                    self._index.append({
                        "path": str(f),
                        "tags": [f.stem.lower()],
                    })

    def select(self, keywords, preferred_type="video"):
        if not self._index:
            return None

        keywords_lower = [k.lower() for k in keywords]
        scored = []
        for asset in self._index:
            if asset["path"] in self._recent_paths:
                continue
            score = sum(3 for t in asset["tags"] if t in keywords_lower)
            score += sum(1 for k in keywords_lower if k in asset["tags"])
            if score > 0:
                scored.append((score, asset))

        if not scored:
            for asset in self._index:
                if asset["path"] not in self._recent_paths:
                    scored.append((0, asset))

        if not scored:
            for asset in self._index:
                scored.append((0, asset))

        if not scored:
            return None

        scored.sort(key=lambda x: (-x[0], random.random()))
        best = scored[0][1]

        self._recent_paths.append(best["path"])
        if len(self._recent_paths) > RECENT_LIMIT:
            self._recent_paths.pop(0)

        return best["path"]

    def has_assets(self):
        return len(self._index) > 0

    def clear_recent(self):
        self._recent_paths = []
