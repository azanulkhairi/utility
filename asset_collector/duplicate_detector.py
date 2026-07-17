from pathlib import Path
from typing import Dict, Optional, Set
from utils import file_checksum


class DuplicateDetector:
    def __init__(self):
        self._known: Dict[str, str] = {}

    def load_index(self, assets: list[Dict]):
        for entry in assets:
            ck = entry.get("checksum")
            if ck:
                self._known[ck] = entry.get("filename", "")

    def is_duplicate(self, filepath: str | Path) -> bool:
        ck = file_checksum(filepath)
        if ck is None:
            return False
        return ck in self._known

    def is_checksum_known(self, checksum: str) -> bool:
        return checksum in self._known

    def known_count(self) -> int:
        return len(self._known)

    def mark(self, checksum: str, filename: str):
        self._known[checksum] = filename
