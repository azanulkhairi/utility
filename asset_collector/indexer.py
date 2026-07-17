import json
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

from logger import CollectorLogger


class Indexer:
    def __init__(self, config, logger: CollectorLogger):
        self._meta_dir = Path(config.metadata_dir)
        self._meta_dir.mkdir(parents=True, exist_ok=True)
        self._index_path = self._meta_dir / "assets_index.json"
        self._log = logger

    def load_index(self) -> List[Dict[str, Any]]:
        if not self._index_path.exists():
            return []
        try:
            return json.loads(self._index_path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, FileNotFoundError):
            return []

    def append_entries(self, entries: List[Dict[str, Any]]):
        if not entries:
            return
        index = self.load_index()
        now = datetime.now().isoformat()
        for e in entries:
            index.append({
                "id": f"{e['provider']}_{e.get('filename', '')}",
                "filename": e.get("filename", ""),
                "category": e.get("category", ""),
                "keyword": e.get("keyword", ""),
                "tags": e.get("tags", []),
                "duration": e.get("duration", 0),
                "resolution": f"{e.get('width', 0)}x{e.get('height', 0)}",
                "provider": e.get("provider", ""),
                "license": e.get("license", ""),
                "checksum": e.get("checksum", ""),
                "download_date": now,
            })
        self._save(index)
        self._log.info(f"  Index: {len(entries)} entries added ({len(index)} total)")

    def _save(self, index: List[Dict[str, Any]]):
        self._index_path.write_text(
            json.dumps(index, indent=2, ensure_ascii=False), encoding="utf-8"
        )
