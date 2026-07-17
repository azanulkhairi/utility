from typing import Dict, Optional
from config import Config
from .base import BaseProvider
from .pexels import PexelsProvider
from .pixabay import PixabayProvider


_REGISTRY: Dict[str, type[BaseProvider]] = {
    "pexels": PexelsProvider,
    "pixabay": PixabayProvider,
}


def get_provider(name: str, config: Config) -> Optional[BaseProvider]:
    cls = _REGISTRY.get(name.lower())
    if cls is None:
        return None
    if cls is PexelsProvider:
        return cls(api_key=config.pexels_api_key)
    if cls is PixabayProvider:
        return cls(api_key=config.pixabay_api_key)
    return cls()


def available_providers(config: Config) -> list[BaseProvider]:
    providers: list[BaseProvider] = []
    for name in config.providers:
        p = get_provider(name, config)
        if p is not None:
            providers.append(p)
    return providers
