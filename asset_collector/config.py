import os
from dataclasses import dataclass, field
from typing import List

try:
    from taxonomy import VALID_CATEGORIES, ASSET_LIBRARY, CATEGORY_RELATIONSHIP
    from taxonomy import SHOT_MATRIX, VISUAL_RULES, DOWNLOAD_PRIORITY

    _HAS_TAXONOMY = True
except ImportError:
    VALID_CATEGORIES = [
        "people", "books", "office", "nature", "city", "study",
        "coffee", "fitness", "technology", "business", "education",
        "money", "health", "family", "abstract",
    ]
    ASSET_LIBRARY = {}
    CATEGORY_RELATIONSHIP = {}
    SHOT_MATRIX = {}
    VISUAL_RULES = {}
    DOWNLOAD_PRIORITY = {}
    _HAS_TAXONOMY = False


@dataclass
class Config:
    providers: List[str] = field(default_factory=lambda: ["pexels", "pixabay"])

    min_assets_per_keyword: int = 5
    max_downloads_per_keyword: int = 20
    video_resolution: str = "1080p"
    parallel_workers: int = 5
    timeout: int = 30
    retry_count: int = 3
    max_results_per_provider: int = 15

    log_level: str = "INFO"
    log_dir: str = os.path.join("assets", "logs")
    metadata_dir: str = os.path.join("assets", "metadata")

    assets_root: str = "assets"
    downloads_dir: str = os.path.join("assets", "downloads")
    cache_dir: str = os.path.join("assets", "cache")

    @property
    def pexels_api_key(self) -> str:
        return os.environ.get("PEXELS_API_KEY", "")

    @property
    def pixabay_api_key(self) -> str:
        return os.environ.get("PIXABAY_API_KEY", "")

    def validate(self) -> list[str]:
        errors = []
        if not self.pexels_api_key and "pexels" in self.providers:
            errors.append("PEXELS_API_KEY not set in environment")
        if not self.pixabay_api_key and "pixabay" in self.providers:
            errors.append("PIXABAY_API_KEY not set in environment")
        if self.parallel_workers < 1:
            errors.append("parallel_workers must be >= 1")
        return errors
