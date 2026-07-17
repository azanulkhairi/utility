"""
Generate viral YouTube titles, descriptions, hashtags, and tags.
Uses Ollama for book-content-relevant metadata.
"""

import json
import requests
from config.settings import load_config


def _call_ollama(prompt, model="freehuntx/qwen3-coder:8b"):
    config = load_config()
    url = f"{config['llm']['ollama_url']}/api/generate"
    resp = requests.post(url, json={"model": model, "prompt": prompt, "stream": False}, timeout=60)
    resp.raise_for_status()
    return resp.json()["response"]


def _clean_json(text):
    import re
    text = text.strip()
    text = re.sub(r'^```(?:json)?\s*', '', text)
    text = re.sub(r'\s*```$', '', text)
    return text


DISCLAIMER_TEXT = (
    "\n\n💡 THIS IS ORIGINAL LIFE-LESSON CONTENT\n"
    "This video shares original self-improvement commentary and personal takeaways inspired by big ideas "
    "on the topic — not a book summary or a replacement for any work. "
    "All opinions expressed are our own. "
    "If these ideas resonate, we recommend exploring the original source to go deeper.\n"
    "#LifeLessons #SelfImprovement #PersonalGrowth"
)

AFFILIATE_TEMPLATE = (
    "\n\n📖 Explore the source: https://amzn.to/4cT9YCO\n"
    "(As an Amazon Associate we may earn from qualifying purchases at no extra cost to you.)"
)


def generate_metadata(book, summary_data, language="en", mode="book"):
    if mode == "lessons":
        prompt = f"""You are a YouTube SEO expert for a FACLESS self-improvement channel. Create viral metadata for a LIFE LESSONS video inspired by a book (NOT a book review — original commentary).

Book inspiration:
- Title: {book['title']}
- Author: {book['author']}
- Hook: {summary_data['hook']}
- Lessons: {', '.join(ch['title'] for ch in summary_data['chapters'])}
- Quote: {summary_data['quote']}

Write in English.
IMPORTANT: This is ORIGINAL self-improvement commentary inspired by the book, NOT a book summary. Safe for monetization, not reused content.

Output JSON ONLY without markdown or other text:
{{
    "title": "Inspirational yet informative title (max 60 chars, use numbers/emojis, e.g. '5 Lessons From Atomic Habits That Changed My Life')",
    "description": "Video description 3-4 paragraphs: p1 hook, p2 the life lessons with our original take, p3 encouragement to reflect/apply, p4 CTA subscribe. Mention this is inspired by the book. Minimum 200 words.",
    "hashtags": ["#selfimprovement", "#personalgrowth", "#lifelessons", "#mindset", "#productivity"],
    "tags": ["self improvement", "life lessons", "personal growth", "mindset", "productivity", book["title"], book["author"], "faceless youtube", "motivation"],
    "thumbnail_text": "Short text for thumbnail (3-4 words)",
    "category": "Education"
}}"""
        try:
            raw = _call_ollama(prompt)
            raw = _clean_json(raw)
            meta = json.loads(raw)
        except Exception as e:
            print(f"  metadata lessons fallback: {e}")
            lessons = ', '.join(ch['title'] for ch in summary_data['chapters'])
            meta = {
                "title": f"5 Life Lessons From {book['title']} That Will Change How You Think",
                "description": (
                    f"Inspired by {book['title']} by {book['author']}, here are 5 powerful life lessons "
                    f"on building better habits, identity, and systems:\n\n{lessons}\n\n"
                    "This is original commentary and personal takeaways — not a book summary. "
                    "If these ideas resonate, we recommend reading the full book to go deeper."
                ),
                "hashtags": ["#selfimprovement", "#personalgrowth", "#lifelessons", "#mindset", "#productivity"],
                "tags": ["self improvement", "life lessons", "personal growth", "mindset", "productivity",
                         book["title"], book["author"], "faceless youtube", "motivation"],
                "thumbnail_text": "5 Life Lessons",
                "category": "Education",
            }
        meta["description"] += (
            "\n\n📚 INSPIRED BY the book (original commentary, not a summary). "
            "If these ideas resonate, we recommend reading the full book to go deeper.\n"
            "#LifeLessons #SelfImprovement #PersonalGrowth"
        )
        meta["tags"].extend(["lifelessons", "selfimprovement", book["title"], book["author"]])
        return meta

    prompt = f"""You are a YouTube SEO expert for a FACELESS self-improvement channel. Create viral metadata for a LIFE-LESSON video.

Topic inspiration (DO NOT name the book in the title or as the main subject):
- Book that inspired the topic: {book['title']} by {book['author']}
- Hook: {summary_data['hook']}
- Core ideas covered: {', '.join(ch['title'] for ch in summary_data['chapters'])}
- Quote: {summary_data['quote']}

Write in English.
IMPORTANT RULES:
- This is ORIGINAL self-improvement / life-lesson commentary, NOT a book review and NOT a book summary.
- The VIDEO TITLE must be a free-standing, curiosity-driving life-lesson headline about the TOPIC, NEVER the book's name.
  Example: for a book about habits, use "How to Effectively Change Your Habits" — NOT "Atomic Habits Book Review".
- Do NOT say "book review" anywhere. The book is only a quiet inspiration mentioned once at the very end.
- Safe for monetization, original commentary.

Output JSON ONLY without markdown or other text:
{{
    "title": "Curiosity-driving life-lesson headline about the TOPIC, max 60 chars, no book name (e.g. 'How to Effectively Change Your Habits')",
    "description": "Video description 3-4 paragraphs: p1 hook about the life problem, p2 the lessons/ideas with original take, p3 encouragement to apply, p4 CTA subscribe. Do NOT call it a book review. Mention the source book only briefly at the very end as inspiration. Minimum 200 words.",
    "hashtags": ["#lifelessons", "#selfimprovement", "#personalgrowth", "#mindset", "#productivity"],
    "tags": ["life lessons", "self improvement", "personal growth", "mindset", "productivity", "faceless youtube", "motivation"],
    "thumbnail_text": "Short thumbnail text about the TOPIC (3-4 words, no book name)",
    "category": "Education"
}}"""

    raw = _call_ollama(prompt)
    raw = _clean_json(raw)
    meta = json.loads(raw)
    meta["description"] += DISCLAIMER_TEXT + AFFILIATE_TEMPLATE
    meta["tags"].extend(["lifelessons", "selfimprovement", "personalgrowth", book["title"], book["author"]])
    return meta


if __name__ == "__main__":
    sample_book = {"title": "Atomic Habits", "author": "James Clear"}
    sample_summary = {
        "hook": "Did you know that small changes can lead to extraordinary results?",
        "key_points": [
            {"title": "1% Better Every Day", "emoji": "📈"},
            {"title": "Habit Stacking", "emoji": "🔗"},
        ],
        "quote": "You do not rise to the level of your goals. You fall to the level of your systems.",
    }
    meta = generate_metadata(sample_book, sample_summary)
    print(json.dumps(meta, indent=2, ensure_ascii=False))
