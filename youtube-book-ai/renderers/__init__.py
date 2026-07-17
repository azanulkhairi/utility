from renderers.illustration import IllustrationRenderer
from renderers.broll import BrollRenderer
from renderers.infographic import InfographicRenderer
from renderers.title import TitleRenderer
from renderers.chapter import ChapterRenderer
from renderers.quote import QuoteRenderer
from renderers.outro import OutroRenderer
from renderers.advanced import AdvancedIllustrationRenderer


RENDERER_MAP = {
    "illustration": IllustrationRenderer,
    "advanced": AdvancedIllustrationRenderer,
    "broll": BrollRenderer,
    "infographic": InfographicRenderer,
    "title": TitleRenderer,
    "chapter": ChapterRenderer,
    "quote": QuoteRenderer,
    "outro": OutroRenderer,
}


def get_renderer(scene_type):
    cls = RENDERER_MAP.get(scene_type)
    if cls is None:
        cls = IllustrationRenderer
    return cls()
