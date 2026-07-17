import json
from pathlib import Path

BOOKS_DB_FILE = Path("books/library.json")
db = json.loads(BOOKS_DB_FILE.read_text(encoding="utf-8-sig"))
used = {b["title"] for b in db if b.get("filename")}
print("Processed books:")
for b in db:
    if b.get("filename"):
        print(f'  - {b["title"]} ({b["filename"]})')

print()

# From summarizer.py BOOKS_DATABASE
BOOKS_DATABASE = [
    {"title": "Atomic Habits", "author": "James Clear", "category": "self-improvement"},
    {"title": "The 7 Habits of Highly Effective People", "author": "Stephen R. Covey", "category": "self-improvement"},
    {"title": "Think and Grow Rich", "author": "Napoleon Hill", "category": "self-improvement"},
    {"title": "How to Win Friends and Influence People", "author": "Dale Carnegie", "category": "self-improvement"},
    {"title": "The Power of Habit", "author": "Charles Duhigg", "category": "self-improvement"},
    {"title": "Mindset", "author": "Carol S. Dweck", "category": "psychology"},
    {"title": "Deep Work", "author": "Cal Newport", "category": "productivity"},
    {"title": "The Psychology of Money", "author": "Morgan Housel", "category": "finance"},
    {"title": "Ikigai", "author": "Héctor García", "category": "self-improvement"},
    {"title": "Sapiens", "author": "Yuval Noah Harari", "category": "history"},
    {"title": "The Art of War", "author": "Sun Tzu", "category": "philosophy"},
    {"title": "Man's Search for Meaning", "author": "Viktor Frankl", "category": "psychology"},
]
print("Next available books:")
for b in BOOKS_DATABASE:
    if b["title"] not in used:
        print(f'  - {b["title"]} by {b["author"]}')
