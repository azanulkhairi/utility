from typing import Any, Dict, List, Optional
import requests
from .base import BaseProvider


PEXELS_SEARCH = "https://api.pexels.com/videos/search"


class PexelsProvider(BaseProvider):
    name = "pexels"

    def __init__(self, api_key: str):
        self._headers = {"Authorization": api_key}

    def search(self, keyword: str, max_results: int = 15) -> List[Dict[str, Any]]:
        resp = requests.get(
            PEXELS_SEARCH,
            headers=self._headers,
            params={"query": keyword, "per_page": max_results, "orientation": "landscape"},
            timeout=30,
        )
        resp.raise_for_status()
        videos = resp.json().get("videos", [])
        return [self._normalize(v) for v in videos]

    def _normalize(self, raw: Dict) -> Dict:
        files = raw.get("video_files", [])
        best = self._pick_best_file(files)
        return {
            "provider": self.name,
            "id": str(raw["id"]),
            "title": raw.get("url", "").split("/")[-1].replace("-", " ") or f"pexels_{raw['id']}",
            "duration": raw.get("duration", 0),
            "width": best.get("width", 0) if best else 0,
            "height": best.get("height", 0) if best else 0,
            "download_url": best.get("link", "") if best else "",
            "image": raw.get("image", ""),
            "tags": [raw.get("url", "")],
            "license": "Pexels License",
        }

    def _pick_best_file(self, files: List[Dict]) -> Optional[Dict]:
        candidates = [f for f in files if f.get("quality") == "hd" and f.get("width", 0) >= 1920]
        if not candidates:
            candidates = sorted(files, key=lambda f: -(f.get("width", 0) or 0))
        return candidates[0] if candidates else None

    def get_download_url(self, result: Dict[str, Any]) -> Optional[str]:
        return result.get("download_url")

    def get_metadata(self, result: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "provider": self.name,
            "provider_id": result["id"],
            "duration": result["duration"],
            "resolution": f"{result['width']}x{result['height']}",
            "tags": result.get("tags", []),
            "license": result.get("license", "Pexels License"),
        }
