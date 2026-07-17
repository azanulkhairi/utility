import hashlib
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Dict, Optional


def sanitize_filename(name: str) -> str:
    name = name.strip().lower()
    name = re.sub(r"[^a-z0-9]+", "_", name)
    return name.strip("_")


def build_asset_filename(category: str, keyword: str, counter: int, ext: str = ".mp4") -> str:
    kw = sanitize_filename(keyword)[:20]
    return f"{category}_{kw}_{counter:04d}{ext}"


def file_checksum(path: str | Path) -> Optional[str]:
    path = Path(path)
    if not path.exists() or not path.is_file():
        return None
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def file_metadata(path: str | Path) -> Dict:
    path = Path(path)
    if not path.exists():
        return {}
    stat = path.stat()
    return {
        "file_path": str(path),
        "file_size": stat.st_size,
        "last_modified": datetime.fromtimestamp(stat.st_mtime).isoformat(),
        "checksum": file_checksum(path),
    }


def ensure_dir(path: str | Path) -> Path:
    p = Path(path)
    p.mkdir(parents=True, exist_ok=True)
    return p
