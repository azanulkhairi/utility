"""Zero-dependency .env loader for the Python side.

Loads key/value pairs from the project-root `.env` into os.environ so the
render/asset/TTS scripts can read them via os.environ.get(...). This mirrors
what the TypeScript process does for its child Python processes, and also
covers the case where a Python script is run directly (e.g.
`python python/tts_generate.py`).

Call `load_env()` as early as possible, before any module-level
`os.environ.get(...)` reads.
"""

import io
import os


def load_env(path=None):
    if path is None:
        candidates = []
        d = os.path.dirname(os.path.abspath(__file__))
        for _ in range(6):
            candidates.append(os.path.join(d, '.env'))
            parent = os.path.dirname(d)
            if parent == d:
                break
            d = parent
        candidates.append(os.path.join(os.getcwd(), '.env'))
        for c in candidates:
            if os.path.exists(c):
                path = c
                break

    if not path or not os.path.exists(path):
        return False

    with io.open(path, 'r', encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, _, value = line.partition('=')
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            # .env always wins over existing shell env vars.
            if key:
                os.environ[key] = value
    return True
