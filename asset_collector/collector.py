import json
from pathlib import Path
from typing import Any, Dict, List

from cache import CacheManager
from config import Config
from downloader import Downloader
from duplicate_detector import DuplicateDetector
from indexer import Indexer
from logger import CollectorLogger
from providers.provider_factory import available_providers
from utils import ensure_dir


def _score_result(result: Dict[str, Any], keyword: str) -> float:
    score = 0.0
    dur = result.get("duration", 0) or 0
    if 5 <= dur <= 30:
        score += 3
    elif 3 <= dur <= 60:
        score += 1
    w = result.get("width", 0) or 0
    h = result.get("height", 0) or 0
    if w >= 1920 and h >= 1080:
        score += 3
    elif w >= 1280 and h >= 720:
        score += 1
    tags = [t.lower() for t in result.get("tags", [])]
    kw_parts = keyword.lower().split()
    score += sum(2 for k in kw_parts if k in " ".join(tags))
    score += 1 if result.get("provider") == "pexels" else 0
    return score


def _deduplicate_results(results: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen_ids = set()
    out = []
    for r in results:
        rid = r.get("id", "")
        if rid and rid not in seen_ids:
            seen_ids.add(rid)
            out.append(r)
    return out


class AssetCollector:
    def __init__(self, config: Config, logger: CollectorLogger):
        self._cfg = config
        self._log = logger

        ensure_dir(config.downloads_dir)
        ensure_dir(config.cache_dir)

        self._cache = CacheManager(config, logger)

        self._dedup = DuplicateDetector()
        self._indexer = Indexer(config, logger)
        existing = self._indexer.load_index()
        self._dedup.load_index(existing)

        self._downloader = Downloader(config, logger, self._dedup)

    def run(self, input_path: str = "assets_needed.json"):
        self._log.info("=" * 56)
        self._log.info("ASSET COLLECTOR PIPELINE STARTED")
        self._log.info("=" * 56)

        segments = self._load_input(input_path)
        if not segments:
            return

        providers = available_providers(self._cfg)
        if not providers:
            self._log.error("No providers available — check API keys")
            return

        self._log.info(f"Providers: {[p.name for p in providers]}")
        self._log.info(f"Segments to process: {len(segments)}\n")

        for i, seg in enumerate(segments, 1):
            self._process_segment(seg, providers, i)

        self._log.info("=" * 56)
        self._log.info("ASSET COLLECTOR PIPELINE FINISHED")
        self._log.info(f"Total unique assets in index: {self._dedup.known_count()}")
        self._log.info("=" * 56)

    def _load_input(self, path: str) -> List[Dict[str, Any]]:
        p = Path(path)
        if not p.exists():
            self._log.error(f"Input file not found: {path}")
            return []
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            return data.get("segments", [])
        except (json.JSONDecodeError, KeyError) as e:
            self._log.error(f"Invalid input JSON: {e}")
            return []

    def _process_segment(self, seg: Dict, providers: list, index: int):
        asset = seg.get("primary_asset", {})
        category = asset.get("category", "unknown")
        keywords = asset.get("search_keywords", [])

        self._log.info(f"[{index}] Category: {category}")

        for kw in keywords:
            if self._cache.has_enough_assets(kw):
                self._log.info(f"  SKIP '{kw}' — cache says sufficient")
                continue

            results = self._search_all(providers, kw)
            if not results:
                self._log.warning(f"  No results for '{kw}'")
                continue

            results = _deduplicate_results(results)
            results.sort(key=lambda r: _score_result(r, kw), reverse=True)
            top = results[: self._cfg.max_downloads_per_keyword]

            downloaded = self._downloader.download_batch(top, category, kw)

            if downloaded:
                self._indexer.append_entries(downloaded)
                self._cache.set_cached_count(kw, len(downloaded))
            else:
                self._log.warning(f"  No files downloaded for '{kw}'")

    def _search_all(
        self, providers: list, keyword: str
    ) -> List[Dict[str, Any]]:
        all_results: List[Dict[str, Any]] = []
        for prov in providers:
            try:
                results = prov.search(keyword, max_results=self._cfg.max_results_per_provider)
                self._log.info(f"  {prov.name}: {len(results)} results for '{keyword}'")
                all_results.extend(results)
            except Exception as e:
                self._log.error(f"  {prov.name} search failed: {e}")
        return all_results
