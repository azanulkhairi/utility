import os
from dotenv import load_dotenv
import json
from pathlib import Path

load_dotenv()

CONFIG_DIR = Path(__file__).parent.parent / "config"
CONFIG_FILE = CONFIG_DIR / "channels.json"

DEFAULT_CONFIG = {
    "channels": [
        {
            "name": "BukuPintar",
            "language": "en",
            "category": "self-improvement",
            "video_length_seconds": 180,
            "tts_lang": "en",
            "tts_voice": "en-US-GuyNeural",
            "manim_theme": "colorful",
            "theme": {
                "bg_color": "1a1a2e",
                "accent_color": "e94560",
                "font_color": "ffffff",
            },
        }
    ],
    "llm": {
        "provider": "ollama",
        "ollama_url": "http://localhost:11434",
        "ollama_model": "freehuntx/qwen3-coder:8b",
        "ollama_options": {
            "temperature": 0.7,
            "num_predict": 131072,
        },
    },
    "output_dir": str(Path(__file__).parent.parent / "output"),
    "books_dir": str(Path(__file__).parent.parent / "books"),
}


def load_config():
    if not CONFIG_FILE.exists():
        CONFIG_FILE.write_text(json.dumps(DEFAULT_CONFIG, indent=2))
        return DEFAULT_CONFIG.copy()
    merged = DEFAULT_CONFIG.copy()
    saved = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    merged.update(saved)
    return merged


def save_config(config):
    CONFIG_FILE.write_text(json.dumps(config, indent=2, ensure_ascii=False), encoding="utf-8")
