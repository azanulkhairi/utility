"""
llm_fallback.py — Abstraksi LLM dengan fallback berjenjang.

Urutan:
1. Ollama (lokal, GRATIS) — utama.
2. OpenRouter (berbayar, butuh API key) — HANYA fallback kalau Ollama gagal/timeout.
   Key diambil dari .env project openstudio-ai (D:/Project/openstudio-ai/.env).

Tujuannya: pipeline tidak berhenti kalau Ollama down, tapi tetap hemat
(default ke Ollama gratis). OpenRouter dipakai sesedikit mungkin.
"""

import os
import re
import requests

# Path ke .env openstudio-ai (berisi OPENROUTER_API_KEY)
_OPENSTUDIO_ENV = r"D:\Project\openstudio-ai\.env"

# Model OpenRouter (pilih yang murah/hemat). Bisa di-override via env.
_OPENROUTER_MODEL = os.environ.get("OPENROUTER_MODEL", "openai/gpt-4o-mini")
_OPENROUTER_TIMEOUT = 120


def _load_openstudio_env():
    """Baca OPENROUTER_API_KEY dari .env openstudio-ai tanpa dependency dotenv."""
    key = os.environ.get("OPENROUTER_API_KEY")
    if key:
        return key
    try:
        with open(_OPENSTUDIO_ENV, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line.startswith("OPENROUTER_API_KEY") and "=" in line:
                    val = line.split("=", 1)[1].strip().strip('"').strip("'")
                    if val:
                        os.environ["OPENROUTER_API_KEY"] = val
                        return val
    except Exception:
        pass
    return None


def _strip_think(text):
    text = re.sub(r'<think>.*?</think>', '', text, flags=re.DOTALL)
    return text.strip()


def call_ollama(prompt, model=None, url=None, timeout=600, temperature=0.7,
                num_predict=65536):
    """Panggil Ollama lokal. Raise Exception kalau gagal."""
    from config.settings import load_config
    cfg = load_config()
    if model is None:
        model = cfg["llm"]["ollama_model"]
    if url is None:
        url = cfg["llm"]["ollama_url"]
    resp = requests.post(
        f"{url}/api/generate",
        json={"model": model, "prompt": prompt, "stream": False,
              "options": {"temperature": temperature, "num_predict": num_predict}},
        timeout=timeout,
    )
    resp.raise_for_status()
    return _strip_think(resp.json()["response"])


def call_openrouter(prompt, model=None, timeout=_OPENROUTER_TIMEOUT,
                    temperature=0.7, max_tokens=4096):
    """Fallback BERBAYAR ke OpenRouter. Hanya dipanggil kalau Ollama gagal."""
    key = _load_openstudio_env()
    if not key:
        raise RuntimeError("OPENROUTER_API_KEY tidak ditemukan (fallback berbayar skip)")
    if model is None:
        model = _OPENROUTER_MODEL
    headers = {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "HTTP-Referer": "https://youtube-book-ai.local",
        "X-Title": "youtube-book-ai",
    }
    body = {
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    resp = requests.post(
        "https://openrouter.ai/api/v1/chat/completions",
        headers=headers, json=body, timeout=timeout,
    )
    resp.raise_for_status()
    return _strip_think(resp.json()["choices"][0]["message"]["content"])


def generate(prompt, use_fallback=True, ollama_timeout=600, **kwargs):
    """
    Coba Ollama dulu (gratis). Kalau gagal/timeout dan use_fallback=True,
    pakai OpenRouter (berbayar). Return teks respons.
    """
    try:
        return call_ollama(prompt, timeout=ollama_timeout, **kwargs)
    except Exception as e:
        if not use_fallback:
            raise
        print(f"  [LLM] Ollama gagal ({e}); fallback OpenRouter (berbayar)...")
        return call_openrouter(prompt, **kwargs)


if __name__ == "__main__":
    # Test cepat (fallback aktif kalau Ollama mati)
    out = generate("Katakan 'hai' dalam satu kata.", use_fallback=True,
                   ollama_timeout=10)
    print("RESP:", out[:80])
