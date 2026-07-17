import json
from pathlib import Path
from typing import Dict, List


class CacheManager:
    def __init__(self, config, logger):
        self._cache_dir = Path(config.cache_dir)
        self._cache_dir.mkdir(parents=True, exist_ok=True)
        self._log = logger
        self._min_per_kw = config.min_assets_per_keyword

    def _cache_path(self, keyword: str) -> Path:
        safe = "".join(c if c.isalnum() or c in "-_" else "_" for c in keyword)
        return self._cache_dir / f"{safe}.json"

    def get_cached_count(self, keyword: str) -> int:
        path = self._cache_path(keyword)
        if not path.exists():
            return 0
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            return data.get("count", 0)
        except (json.JSONDecodeError, KeyError):
            return 0

    def has_enough_assets(self, keyword: str) -> bool:
        count = self.get_cached_count(keyword)
        return count >= self._min_per_kw

    def set_cached_count(self, keyword: str, count: int):
        path = self._cache_path(keyword)
        data = {"keyword": keyword, "count": count}
        path.write_text(json.dumps(data, indent=2), encoding="utf-8")
        self._log.info(f"  Cache: {keyword} → {count} assets")
