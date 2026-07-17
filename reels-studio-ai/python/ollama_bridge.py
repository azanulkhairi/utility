"""
OpenStudio AI — Python Ollama Bridge v1.0
Calls local Ollama LLM (gemma3:12b, etc.) from Python pipeline.
Used for: script enrichment, dynamic SSML emphasis, scene prompt engineering.
"""

import json
import os
import requests
import time
from typing import Optional

# Load keys from project-root .env (no-op if already in the environment).
try:
    from dotenv_loader import load_env
    load_env()
except Exception:
    pass

OLLAMA_URL = "http://127.0.0.1:11434"
DEFAULT_MODEL = os.environ.get("OLLAMA_MODEL", "gemma3:12b")


class OllamaClient:
    def __init__(self, base_url: str = OLLAMA_URL, model: str = DEFAULT_MODEL):
        self.base_url = base_url.rstrip("/")
        self.model = model

    def complete(
        self,
        system_prompt: str = "",
        user_prompt: str = "",
        temperature: float = 0.7,
        max_tokens: int = 4096,
        format: Optional[str] = None,
    ) -> str:
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        if user_prompt:
            messages.append({"role": "user", "content": user_prompt})

        payload = {
            "model": self.model,
            "messages": messages,
            "stream": False,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if format:
            payload["format"] = format

        try:
            resp = requests.post(
                f"{self.base_url}/api/chat",
                json=payload,
                timeout=300,
            )
            resp.raise_for_status()
            data = resp.json()
            return data.get("message", {}).get("content", "")
        except Exception as e:
            print(f"[Ollama] Error: {e}")
            return ""

    def generate_script_section(
        self, topic: str, section_type: str, previous_text: str = ""
    ) -> str:
        system = (
            "You are a professional YouTube scriptwriter. "
            "Write engaging, concise script sections with emotional impact. "
            "Include [VISUAL: description] cues for visuals."
        )
        user = f"""Write a script section for a video about: {topic}
Section type: {section_type}
Previous section: {previous_text[:200] if previous_text else 'None — this is the opening'}

Requirements:
- 50-100 words
- Include one [VISUAL: ...] cue
- Emotional hook
- Clear, conversational language"""
        return self.complete(system, user, temperature=0.8)

    def enrich_ssml(
        self, text: str, emotion: str = ""
    ) -> str:
        """Add SSML emphasis tags to text using LLM understanding."""
        system = (
            "You add SSML <emphasis> tags to text for better TTS delivery. "
            "Wrap key words/phrases in <emphasis level='strong'>{word}</emphasis>. "
            "Add <break time='500ms'/> after important statements. "
            "Output ONLY the SSML-tagged text."
        )
        user = f"Emotion: {emotion or 'neutral'}\nText: {text}"
        return self.complete(system, user, temperature=0.3, max_tokens=2048)

    def generate_image_prompt(
        self, scene_description: str, emotion: str = "", style: str = ""
    ) -> str:
        """Generate a concise SD prompt (max 70 tokens for CLIP compatibility)."""
        system = (
            "You write concise Stable Diffusion prompts. MAX 70 TOKENS. "
            "Include subject, setting, lighting, colors. No meta commentary."
        )
        user = f"""Scene: {scene_description}
Emotion: {emotion or 'neutral'}
Style: {style or 'cinematic'}
Write ONE short sentence (max 70 words):"""
        return self.complete(system, user, temperature=0.6, max_tokens=120)

    def check_health(self) -> bool:
        try:
            resp = requests.get(f"{self.base_url}/api/tags", timeout=5)
            return resp.status_code == 200
        except Exception:
            return False


_default_client: Optional[OllamaClient] = None


def get_ollama(model: str = DEFAULT_MODEL) -> OllamaClient:
    global _default_client
    if _default_client is None:
        _default_client = OllamaClient(model=model)
    return _default_client


if __name__ == "__main__":
    import sys
    client = OllamaClient()
    if not client.check_health():
        print("[Ollama] Not running! Start ollama first.")
        sys.exit(1)
    print(f"[Ollama] Connected. Model: {client.model}")
    test = client.complete(
        user_prompt="Say 'Hello from OpenStudio AI!' in exactly one sentence.",
        temperature=0.3,
    )
    print(f"[Ollama] Test response: {test}")
