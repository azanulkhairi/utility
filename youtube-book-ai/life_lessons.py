"""
life_lessons.py — Pivot konten dari "book review" ke "life lessons / self-improvement".

Tujuannya supaya video lebih aman untuk monetisasi YouTube (reused-content policy):
- Narasi adalah INSIGHT ORISINAL + COMMENTARY, bukan ringkasan isi buku
- Buku hanya jadi "sumber inspirasi", tidak membacakan isi
- Tiap scene berisi opini pribadi, analogi, dan aplikasi nyata

Modul ini memakai Ollama (sudah ada di config) — gratis & lokal.
"""

import json
import re
from summarizer import _call_ollama, _parse_json, _validate_summary, _extract_json


def build_life_lessons_prompt(book, language="en"):
    """
    Hasilkan prompt yang meminta 'life lessons' orisinal berbasis buku,
    BUKAN review/chapter-by-chapter. Lebih pendek & padat (cocok shorts/longform).
    """
    cat = book.get("category", "self-improvement")
    return f"""Create a FACLESS SELF-IMPROVEMENT / LIFE LESSONS video script in English, inspired by the book "{book['title']}" by {book['author']} ({cat}).

IMPORTANT — THIS IS ORIGINAL COMMENTARY, NOT A BOOK SUMMARY:
- Do NOT summarize the book chapter by chapter.
- Instead, extract 5 POWERFUL LIFE LESSONS the book inspires, and explain each as YOUR OWN original insight + opinion.
- Write like a thoughtful creator sharing hard-won wisdom with a friend. Add personal commentary ("Here's what I think...", "Most people get this wrong...").
- This is educational/inspirational commentary — safe for monetization, not a substitute for the book.

STRUCTURE:
- hook: 1-2 sentences that stop the scroll (curiosity + tension).
- intro: 2-3 sentences why this matters.
    - chapters: EXACTLY 5 lessons. Each lesson has:
    - title: a punchy lesson title (e.g. "Small Systems Beat Big Goals")
    - emoji: one relevant emoji
    - point: ONE punchy key takeaway sentence (max 12 words, easy to read as subtitle, e.g. "Tiny daily systems beat big yearly goals."). This is the CORE MESSAGE shown as subtitle.
    - summary.narration: 6-10 sentences of ORIGINAL insight + opinion + analogy. Make it feel like a real "aha". Include 1 sentence of personal take.
    - summary.vis_description: scene direction for animation (character, setting, mood, camera, color). MUST start with one of: people, mind, goal, routine, light, grow, nature, book.
    - example.narration: 4-7 sentences, a concrete relatable story/analogy proving the lesson.
    - example.vis_description: scene direction for the story animation.
- quote: one powerful original or book-inspired line (1-2 sentences).
- closing: 2-3 sentences personal verdict.
- call_to_action: short subscribe/like nudge.

Output ONLY valid JSON:
{{
  "hook": "...",
  "intro": "...",
  "chapters": [
    {{
      "number": 1,
      "title": "Lesson title",
      "emoji": "🌱",
      "point": "Core takeaway sentence (max 12 words).",
      "summary": {{ "narration": "...", "vis_description": "people ..." }},
      "example": {{ "narration": "...", "vis_description": "people ..." }}
    }}
  ],
  "quote": "...",
  "closing": "...",
  "call_to_action": "..."
}}

RULES: No double quotes inside text. Casual, warm, punchy. Output ONLY JSON."""


def summarize_as_life_lessons(book, language="en"):
    print("  Prompt Ollama (life-lessons mode)...")
    prompt = build_life_lessons_prompt(book, language)
    raw = _call_ollama(prompt)
    data = _parse_json(raw)
    # Tangani struktur lesson (summary/example) vs book (ringkasan/contoh)
    data = _validate_lessons(data)
    print(f"  {len(data['chapters'])} life lessons generated")
    return data


def _validate_lessons(data):
    if "chapters" not in data or not data["chapters"]:
        raise ValueError("No lessons generated")
    for key in ["hook", "intro", "quote", "closing", "call_to_action"]:
        if key not in data or not str(data.get(key, "")).strip():
            data[key] = "Keep learning, keep growing."
    seen = set()
    out = []
    for idx, ch in enumerate(data["chapters"]):
        if "number" not in ch:
            ch["number"] = idx + 1
        title = ch.get("title", "").strip().lower()
        if not title or title in seen:
            continue
        seen.add(title)
        sumr = ch.get("summary", ch.get("ringkasan", {}))
        exr = ch.get("example", ch.get("contoh", {}))
        if isinstance(sumr, str):
            sumr = {"narration": sumr, "vis_description": ""}
        if isinstance(exr, str):
            exr = {"narration": exr, "vis_description": ""}
        ch["ringkasan"] = {
            "narration": sumr.get("narration", ""),
            "vis_description": sumr.get("vis_description", ""),
        }
        ch["contoh"] = {
            "narration": exr.get("narration", ""),
            "vis_description": exr.get("vis_description", ""),
        }
        # Inti point (subtitle shorts)
        pt = ch.get("point", "")
        if not pt or len(str(pt).split()) > 14:
            # fallback: ambil kalimat pendek dari summary
            import re
            sents = re.split(r'(?<=[.!?])\s+', ch["ringkasan"]["narration"])
            sents = [s for s in sents if 4 <= len(s.split()) <= 14]
            pt = sents[0] if sents else ch["ringkasan"]["narration"][:80]
        ch["point"] = str(pt).strip()
        out.append(ch)
    data["chapters"] = out[:5]
    return data
