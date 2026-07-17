from typing import Any, Dict, List, Optional
import requests
from .base import BaseProvider


PIXABAY_VIDEOS = "https://pixabay.com/api/videos/"


class PixabayProvider(BaseProvider):
    name = "pixabay"

    def __init__(self, api_key: str):
        self._api_key = api_key

    def search(self, keyword: str, max_results: int = 15) -> List[Dict[str, Any]]:
        resp = requests.get(
            PIXABAY_VIDEOS,
            params={
                "key": self._api_key,
                "q": keyword,
                "per_page": max_results,
                "safesearch": "true",
            },
            timeout=30,
        )
        resp.raise_for_status()
        hits = resp.json().get("hits", [])
        return [self._normalize(h) for h in hits]

    def _normalize(self, raw: Dict) -> Dict:
        videos = raw.get("videos", {})
        best = self._pick_best(videos)
        return {
            "provider": self.name,
            "id": str(raw["id"]),
            "title": raw.get("tags", "").split(",")[0].strip() or f"pixabay_{raw['id']}",
            "duration": raw.get("duration", 0),
            "width": best.get("width", 0) if best else 0,
            "height": best.get("height", 0) if best else 0,
            "download_url": best.get("url", "") if best else "",
            "image": raw.get("pageURL", ""),
            "tags": [t.strip() for t in raw.get("tags", "").split(",")],
            "license": "Pixabay License",
        }

    def _pick_best(self, videos: Dict) -> Optional[Dict]:
        for key in ("large", "medium", "small", "tiny"):
            entry = videos.get(key)
            if entry and entry.get("url"):
                return entry
        return None

    def get_download_url(self, result: Dict[str, Any]) -> Optional[str]:
        return result.get("download_url")

    def get_metadata(self, result: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "provider": self.name,
            "provider_id": result["id"],
            "duration": result["duration"],
            "resolution": f"{result['width']}x{result['height']}",
            "tags": result.get("tags", []),
            "license": result.get("license", "Pixabay License"),
        }
