"""
Professional Asset Taxonomy for Documentary-Grade Video Production.
Replaces the shallow VALID_CATEGORIES with a production-ready taxonomy system.
"""

from .categories import ASSET_LIBRARY
from .relationships import CATEGORY_RELATIONSHIP
from .shot_matrix import SHOT_MATRIX
from .visual_rules import VISUAL_RULES
from .priority import DOWNLOAD_PRIORITY, ASSET_COUNTS

# Flat list of all valid category slugs for backward compatibility
VALID_CATEGORIES = sorted(ASSET_LIBRARY.keys())

def get_category(slug: str):
    return ASSET_LIBRARY.get(slug)

def get_search_keywords(category_slug: str) -> list[str]:
    cat = ASSET_LIBRARY.get(category_slug)
    if not cat:
        return []
    return cat.get("search_keywords", [])

def get_related_categories(slug: str) -> list[dict]:
    return CATEGORY_RELATIONSHIP.get(slug, [])

def get_shot_distribution(slug: str) -> dict:
    return SHOT_MATRIX.get(slug, {})

def get_visual_rules() -> dict:
    return VISUAL_RULES

def get_download_priority() -> dict:
    return DOWNLOAD_PRIORITY

def get_asset_counts() -> dict:
    return ASSET_COUNTS
