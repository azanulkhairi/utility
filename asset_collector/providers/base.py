from abc import ABC, abstractmethod
from typing import Any, Dict, List, Optional


class BaseProvider(ABC):
    name: str = ""

    @abstractmethod
    def search(self, keyword: str, max_results: int = 15) -> List[Dict[str, Any]]:
        ...

    @abstractmethod
    def get_download_url(self, result: Dict[str, Any]) -> Optional[str]:
        ...

    @abstractmethod
    def get_metadata(self, result: Dict[str, Any]) -> Dict[str, Any]:
        ...
