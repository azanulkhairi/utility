from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any, Dict, List, Optional
import requests

from config import Config
from duplicate_detector import DuplicateDetector
from logger import CollectorLogger
from utils import build_asset_filename, ensure_dir, file_checksum


class Downloader:
    def __init__(self, config: Config, logger: CollectorLogger, dedup: DuplicateDetector):
        self._cfg = config
        self._log = logger
        self._dedup = dedup
        self._counter: Dict[str, int] = {}

    def download_batch(
        self,
        results: List[Dict[str, Any]],
        category: str,
        keyword: str,
    ) -> List[Dict[str, Any]]:
        downloaded: List[Dict[str, Any]] = []
        keyword_dir = Path(self._cfg.downloads_dir) / category
        ensure_dir(keyword_dir)

        self._counter[keyword] = self._counter.get(keyword, 0)

        with ThreadPoolExecutor(max_workers=self._cfg.parallel_workers) as pool:
            futures = []
            for res in results:
                if self._counter[keyword] >= self._cfg.max_downloads_per_keyword:
                    break
                future = pool.submit(self._download_one, res, keyword_dir, category, keyword)
                futures.append(future)

            for f in as_completed(futures):
                try:
                    entry = f.result()
                    if entry is not None:
                        downloaded.append(entry)
                        self._counter[keyword] += 1
                except Exception as exc:
                    self._log.error(f"  Download task failed: {exc}")

        self._log.info(f"  Downloaded {len(downloaded)} assets for '{keyword}' -> {category}/")
        return downloaded

    def _download_one(
        self,
        result: Dict[str, Any],
        dest_dir: Path,
        category: str,
        keyword: str,
    ) -> Optional[Dict[str, Any]]:
        url = result.get("download_url")
        if not url:
            return None

        ext = Path(url.split("?")[0]).suffix or ".mp4"
        counter = self._counter.get(keyword, 0) + 1
        filename = build_asset_filename(category, keyword, counter, ext)
        filepath = dest_dir / filename

        if filepath.exists():
            ck = file_checksum(filepath)
            if ck and self._dedup.is_checksum_known(ck):
                self._log.info(f"  Skip (duplicate): {filename}")
                return None
            self._log.info(f"  Skip (exists): {filename}")
            return None

        try:
            resp = requests.get(url, timeout=self._cfg.timeout)
            resp.raise_for_status()

            filepath.write_bytes(resp.content)

            ck = file_checksum(filepath)
            if ck and self._dedup.is_checksum_known(ck):
                filepath.unlink()
                self._log.info(f"  Remove duplicate after download: {filename}")
                return None

            self._dedup.mark(ck, filename) if ck else None
            self._log.info(f"  OK: {filename} ({result.get('duration', '?')}s) [{result['provider']}]")
        except requests.RequestException as e:
            self._log.error(f"  FAIL: {filename} — {e}")
            return None

        return {
            "filename": filename,
            "filepath": str(filepath),
            "category": category,
            "keyword": keyword,
            "provider": result.get("provider", "?"),
            "duration": result.get("duration", 0),
            "width": result.get("width", 0),
            "height": result.get("height", 0),
            "checksum": ck or "",
            "tags": result.get("tags", []),
            "license": result.get("license", ""),
        }
