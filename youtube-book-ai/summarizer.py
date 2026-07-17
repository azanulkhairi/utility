import json
import re
from pathlib import Path
import requests
from config.settings import load_config


BOOKS_DB_FILE = Path(__file__).parent / "books" / "library.json"

BOOKS_DATABASE = [
    {"title": "Atomic Habits", "author": "James Clear", "category": "self-improvement"},
    {"title": "The 7 Habits of Highly Effective People", "author": "Stephen R. Covey", "category": "self-improvement"},
    {"title": "Think and Grow Rich", "author": "Napoleon Hill", "category": "self-improvement"},
    {"title": "How to Win Friends and Influence People", "author": "Dale Carnegie", "category": "self-improvement"},
    {"title": "The Power of Habit", "author": "Charles Duhigg", "category": "self-improvement"},
    {"title": "Mindset", "author": "Carol S. Dweck", "category": "psychology"},
    {"title": "Deep Work", "author": "Cal Newport", "category": "productivity"},
    {"title": "The Psychology of Money", "author": "Morgan Housel", "category": "finance"},
    {
        "title": "Ikigai", 
        "author": "Héctor García", 
        "category": "self-improvement",
        "chapters": [
            "Ikigai: The Art of Staying Young While Growing Old",
            "Antiaging Secrets: Little Things that Add Up to a Long and Happy Life",
            "From Logotherapy to Ikigai: How to Live Longer and Better by Finding Your Purpose",
            "Find Flow in Everything You Do: How to Turn Work and Free Time Into Spaces for Growth",
            "Masters of Longevity: Words of Wisdom from the Longest-Living People in the World",
            "Lessons from Japan's Centenarians: Traditions and Proverbs for Happiness and Longevity",
            "The Ikigai Diet: What the World's Longest-Living People Eat and Drink",
            "Gentle Movements, Longer Life: Exercises from the East that Promote Health and Longevity",
            "Resilience and Wabi-Sabi: How to Face Life's Challenges Without Letting Stress and Worry Age You"
        ]
    },
    {"title": "Sapiens", "author": "Yuval Noah Harari", "category": "history"},
    {"title": "The Art of War", "author": "Sun Tzu", "category": "philosophy"},
    {"title": "Man's Search for Meaning", "author": "Viktor Frankl", "category": "psychology"},
    {"title": "The Alchemist", "author": "Paulo Coelho", "category": "fiction"},
    {"title": "Rich Dad Poor Dad", "author": "Robert Kiyosaki", "category": "finance"},
    {"title": "The 48 Laws of Power", "author": "Robert Greene", "category": "self-improvement"},
    {"title": "The Lean Startup", "author": "Eric Ries", "category": "business"},
    {"title": "Zero to One", "author": "Peter Thiel", "category": "business"},
    {"title": "The Subtle Art of Not Giving a F*ck", "author": "Mark Manson", "category": "self-improvement"},
    {"title": "Filosofi Teras", "author": "Henry Manampiring", "category": "philosophy"},
    {"title": "Laut Bercerita", "author": "Leila S. Chudori", "category": "fiction"},
    {"title": "Bumi Manusia", "author": "Pramoedya Ananta Toer", "category": "fiction"},
    {"title": "The Power of Now", "author": "Eckhart Tolle", "category": "spirituality"},
    {"title": "Sebuah Seni untuk Bersikap Bodoh Amat", "author": "Mark Manson", "category": "self-improvement"},
    {"title": "Start with Why", "author": "Simon Sinek", "category": "business"},
    {"title": "Daring Greatly", "author": "Brené Brown", "category": "psychology"},
    {"title": "1984", "author": "George Orwell", "category": "fiction"},
    {"title": "To Kill a Mockingbird", "author": "Harper Lee", "category": "fiction"},
    {"title": "The Great Gatsby", "author": "F. Scott Fitzgerald", "category": "fiction"},
    {"title": "One Hundred Years of Solitude", "author": "Gabriel García Márquez", "category": "fiction"},
    {"title": "Pride and Prejudice", "author": "Jane Austen", "category": "fiction"},
    {"title": "The Catcher in the Rye", "author": "J.D. Salinger", "category": "fiction"},
    {"title": "Brave New World", "author": "Aldous Huxley", "category": "fiction"},
    {"title": "Animal Farm", "author": "George Orwell", "category": "fiction"},
    {"title": "Crime and Punishment", "author": "Fyodor Dostoevsky", "category": "fiction"},
    {"title": "The Hobbit", "author": "J.R.R. Tolkien", "category": "fiction"},
    {"title": "The Lord of the Rings", "author": "J.R.R. Tolkien", "category": "fiction"},
    {"title": "Guns, Germs, and Steel", "author": "Jared Diamond", "category": "history"},
    {"title": "Homo Deus", "author": "Yuval Noah Harari", "category": "history"},
    {"title": "A Brief History of Time", "author": "Stephen Hawking", "category": "science"},
    {"title": "Cosmos", "author": "Carl Sagan", "category": "science"},
    {"title": "The Selfish Gene", "author": "Richard Dawkins", "category": "science"},
    {"title": "Thinking, Fast and Slow", "author": "Daniel Kahneman", "category": "psychology"},
    {"title": "Blink", "author": "Malcolm Gladwell", "category": "psychology"},
    {"title": "Outliers", "author": "Malcolm Gladwell", "category": "psychology"},
    {"title": "Grit", "author": "Angela Duckworth", "category": "psychology"},
    {"title": "Quiet", "author": "Susan Cain", "category": "psychology"},
    {"title": "Flow", "author": "Mihaly Csikszentmihalyi", "category": "psychology"},
    {"title": "Meditations", "author": "Marcus Aurelius", "category": "philosophy"},
    {"title": "Beyond Good and Evil", "author": "Friedrich Nietzsche", "category": "philosophy"},
    {"title": "The Republic", "author": "Plato", "category": "philosophy"},
    {"title": "The Intelligent Investor", "author": "Benjamin Graham", "category": "finance"},
    {"title": "Principles", "author": "Ray Dalio", "category": "finance"},
    {"title": "The Millionaire Next Door", "author": "Thomas J. Stanley", "category": "finance"},
    {"title": "Good to Great", "author": "Jim Collins", "category": "business"},
    {"title": "Measure What Matters", "author": "John Doerr", "category": "business"},
    {"title": "The E-Myth Revisited", "author": "Michael E. Gerber", "category": "business"},
    {"title": "Blue Ocean Strategy", "author": "W. Chan Kim", "category": "business"},
    {"title": "The Hard Thing About Hard Things", "author": "Ben Horowitz", "category": "business"},
    {"title": "Influence", "author": "Robert B. Cialdini", "category": "psychology"},
    {"title": "Drive", "author": "Daniel H. Pink", "category": "productivity"},
    {"title": "Getting Things Done", "author": "David Allen", "category": "productivity"},
    {"title": "The 4-Hour Workweek", "author": "Tim Ferriss", "category": "productivity"},
    {"title": "Essentialism", "author": "Greg McKeown", "category": "productivity"},
    {"title": "The 5 AM Club", "author": "Robin Sharma", "category": "productivity"},
    {"title": "Make Your Bed", "author": "William H. McRaven", "category": "self-improvement"},
    {"title": "Can't Hurt Me", "author": "David Goggins", "category": "self-improvement"},
    {"title": "The Daily Stoic", "author": "Ryan Holiday", "category": "philosophy"},
    {"title": "Ego Is the Enemy", "author": "Ryan Holiday", "category": "self-improvement"},
    {"title": "The Obstacle Is the Way", "author": "Ryan Holiday", "category": "self-improvement"},
    {"title": "The Courage to Be Disliked", "author": "Ichiro Kishimi", "category": "psychology"},
    {"title": "Manusia Setengah Salmon", "author": "Raditya Dika", "category": "fiction"},
    {"title": "Laskar Pelangi", "author": "Andrea Hirata", "category": "fiction"},
    {"title": "Perahu Kertas", "author": "Dee Lestari", "category": "fiction"},
    {"title": "Supernova: Ksatria, Puteri, dan Bintang Jatuh", "author": "Dee Lestari", "category": "fiction"},
    {"title": "Cantik Itu Luka", "author": "Eka Kurniawan", "category": "fiction"},
    {"title": "Gadis Kretek", "author": "Ratih Kumala", "category": "fiction"},
    {"title": "The Prophet", "author": "Kahlil Gibran", "category": "poetry"},
    {"title": "Siddhartha", "author": "Hermann Hesse", "category": "fiction"},
    {"title": "The Book Thief", "author": "Markus Zusak", "category": "fiction"},
    {"title": "The Kite Runner", "author": "Khaled Hosseini", "category": "fiction"},
    {"title": "A Thousand Splendid Suns", "author": "Khaled Hosseini", "category": "fiction"},
    {"title": "Life of Pi", "author": "Yann Martel", "category": "fiction"},
    {"title": "The Road", "author": "Cormac McCarthy", "category": "fiction"},
    {"title": "Frankenstein", "author": "Mary Shelley", "category": "fiction"},
    {"title": "Dracula", "author": "Bram Stoker", "category": "fiction"},
    {"title": "Dune", "author": "Frank Herbert", "category": "fiction"},
    {"title": "Neuromancer", "author": "William Gibson", "category": "fiction"},
    {"title": "Foundation", "author": "Isaac Asimov", "category": "fiction"},
    {"title": "Fahrenheit 451", "author": "Ray Bradbury", "category": "fiction"},
    {"title": "Slaughterhouse-Five", "author": "Kurt Vonnegut", "category": "fiction"},
    {"title": "The Picture of Dorian Gray", "author": "Oscar Wilde", "category": "fiction"},
    {"title": "Les Misérables", "author": "Victor Hugo", "category": "fiction"},
    {"title": "War and Peace", "author": "Leo Tolstoy", "category": "fiction"},
    {"title": "Anna Karenina", "author": "Leo Tolstoy", "category": "fiction"},
    {"title": "The Brothers Karamazov", "author": "Fyodor Dostoevsky", "category": "fiction"},
    {"title": "The Odyssey", "author": "Homer", "category": "poetry"},
    {"title": "The Divine Comedy", "author": "Dante Alighieri", "category": "poetry"},
    {"title": "The Metamorphosis", "author": "Franz Kafka", "category": "fiction"},
    {"title": "The Stranger", "author": "Albert Camus", "category": "philosophy"},
    {"title": "The Myth of Sisyphus", "author": "Albert Camus", "category": "philosophy"},
    {"title": "Being and Nothingness", "author": "Jean-Paul Sartre", "category": "philosophy"},
    {"title": "The Prince", "author": "Niccolò Machiavelli", "category": "politics"},
    {"title": "Leviathan", "author": "Thomas Hobbes", "category": "politics"},
    {"title": "The Wealth of Nations", "author": "Adam Smith", "category": "economics"},
    {"title": "Capital in the Twenty-First Century", "author": "Thomas Piketty", "category": "economics"},
    {"title": "Freakonomics", "author": "Steven D. Levitt", "category": "economics"},
    {"title": "The Black Swan", "author": "Nassim Nicholas Taleb", "category": "finance"},
    {"title": "Fooled by Randomness", "author": "Nassim Nicholas Taleb", "category": "finance"},
    {"title": "Antifragile", "author": "Nassim Nicholas Taleb", "category": "philosophy"},
    {"title": "The Tipping Point", "author": "Malcolm Gladwell", "category": "sociology"},
    {"title": "Civilization and Its Discontents", "author": "Sigmund Freud", "category": "psychology"},
    {"title": "The Archetypes and the Collective Unconscious", "author": "Carl Jung", "category": "psychology"},
    {"title": "The Hero with a Thousand Faces", "author": "Joseph Campbell", "category": "mythology"},
    {"title": "The Silk Roads", "author": "Peter Frankopan", "category": "history"},
    {"title": "A People's History of the United States", "author": "Howard Zinn", "category": "history"},
    {"title": "The Gene", "author": "Siddhartha Mukherjee", "category": "science"},
    {"title": "The Emperor of All Maladies", "author": "Siddhartha Mukherjee", "category": "science"},
    {"title": "When Breath Becomes Air", "author": "Paul Kalanithi", "category": "biography"},
    {"title": "Steve Jobs", "author": "Walter Isaacson", "category": "biography"},
    {"title": "Elon Musk", "author": "Walter Isaacson", "category": "biography"},
    {"title": "Shoe Dog", "author": "Phil Knight", "category": "biography"},
    {"title": "Educated", "author": "Tara Westover", "category": "biography"},
    {"title": "Becoming", "author": "Michelle Obama", "category": "biography"}
];



def _init_book_db():
    if not BOOKS_DB_FILE.exists():
        BOOKS_DB_FILE.write_text(json.dumps([], indent=2), encoding="utf-8")
    return json.loads(BOOKS_DB_FILE.read_text(encoding="utf-8-sig"))


def _save_book_db(db):
    BOOKS_DB_FILE.write_text(json.dumps(db, indent=2, ensure_ascii=False), encoding="utf-8")


def list_available_books():
    db = _init_book_db()
    used = {b["title"] for b in db if b.get("filename")}
    return [b for b in BOOKS_DATABASE if b["title"] not in used]


def list_processed_books():
    return _init_book_db()


def get_book_by_title(title):
    db = _init_book_db()
    used = {b["title"] for b in db if b.get("filename")}
    for b in BOOKS_DATABASE:
        if b["title"].lower() == title.lower() and b["title"] not in used:
            return b
    return None


def get_next_book():
    db = _init_book_db()
    used_titles = {b["title"] for b in db}
    for book in BOOKS_DATABASE:
        if book["title"] not in used_titles:
            return book
    return None


def mark_book_done(book, summary, filename):
    db = _init_book_db()
    db.append({
        "title": book["title"],
        "author": book["author"],
        "summary_preview": summary[:100],
        "filename": filename,
    })
    _save_book_db(db)


def build_prompt(book, language="en"):
    chapters_hint = ""
    if book.get("chapters"):
        chapters_list = "\n".join(f"  {i+1}. {ch}" for i, ch in enumerate(book["chapters"]))
        chapters_hint = f"""

TOPIC REFERENCES FROM THE BOOK (use ONLY as general topic inspiration, DO NOT copy
these titles verbatim, DO NOT mention them on screen):
{chapters_list}

"""
    return f"""Create a COMPREHENSIVE yet EASY TO UNDERSTAND animated LIFE-LESSON video script in English. This is ORIGINAL educational self-improvement commentary inspired by the book's themes — NOT a book review and NOT a summary of the book.

Book (used only as quiet background inspiration, NEVER named as the main subject on screen):
"{book['title']}" - {book['author']}

IMPORTANT FAIR-USE RULES (MUST FOLLOW):
- This is a commentary/review video. DO NOT read, quote, or disclose specific chapter
  contents, exact plots, or verbatim passages from the book.
- DO NOT use the book's real chapter titles anywhere (on screen or in audio).
- Instead, break the book's ideas into YOUR OWN short segments, each titled with a
  GENERIC CORE-IDEA / KEY-TAKEAWAY phrase (e.g. "Why small habits win", "The power of
  starting ugly", "Systems beat goals"). These titles must be original, paraphrased
  big ideas — never the original chapter names.
- Keep each segment conceptual and educational, not a chapter-by-chapter retelling.

Write several segments covering the book's main ideas. Each segment has 2 parts:
REVIEW (deep but easy-to-understand concept explanation with personal insight) and
EXAMPLE (real story/analogy that makes the concept feel alive and relevant).{chapters_hint}

CORE PRINCIPLE — EXPLAIN COMPREHENSIVELY BUT SIMPLY:
Imagine you are explaining this concept to a close friend who knows nothing about the topic. Goal: they understand FULLY without needing to ask further questions. How:
- Unpack the concept LAYER BY LAYER: start with the core idea, then why it matters, then how it works, then how to apply it
- Use ANALOGIES and COMPARISONS from everyday life that are instantly imaginable
- Give CONCRETE EXAMPLES that are relatable (not abstract theory)
- Use natural, flowing everyday language like a casual conversation
- Avoid complex jargon; if unavoidable, explain it simply first
- Each segment must deliver COMPLETE understanding, not just surface definitions
- IMPORTANT: Occasionally add brief personal commentary like "In my opinion..." or "What's fascinating is..." to show this is a REVIEW with perspective, not a pure summary

Each section needs:
- narration: voiceover narration text. Explain in detail, deeply, and SUPER EASY TO DIGEST. Use analogies, concrete examples, and everyday language so it feels like learning from a patient friend. Each segment should have 10-15 naturally flowing sentences. Include 1-2 sentences of personal review/opinion per segment to establish fair use as commentary.
- vis_description: VISUAL DESCRIPTION for the animation scene. Describe in detail: character, setting, atmosphere, lighting, camera angle, colors — as if giving directions to an animator.

MANDATORY: vis_description MUST start with one of these keywords (choose the most appropriate): book, nature, grow, people, goal, mind, routine, light, money, love. Examples:
"book someone reading in a library surrounded by stacks of books"
"nature mountain landscape with a river and green trees in the morning"
"grow small plant growing and developing with fresh green leaves"

Output JSON:
{{
    "hook": "1-2 strong opening sentences that spark curiosity.",
    "intro": "Opening paragraph explaining why this book matters, author background, and what will be learned. Minimum 150 words. Make it flowing and engaging. DO NOT mention chapter titles.",
    "chapters": [
        {{
            "number": 1,
            "title": "Your OWN short core-idea / key-takeaway phrase (original, paraphrased big idea, NOT the book's real chapter title)",
            "emoji": "🌱",
            "summary": {{
                "narration": "VERY COMPREHENSIVE yet SUPER EASY TO UNDERSTAND concept explanation with brief personal insight. Minimum 10-15 flowing sentences. Start with the core idea, why it matters, how it works, then give an analogy for instant clarity. End with 1 sentence of personal take. DO NOT quote or reveal specific book content.",
                "vis_description": "Visual scene description for concept animation."
            }},
            "example": {{
                "narration": "A story, analogy, or real example relevant to this segment's idea. Minimum 10-15 sentences. Make it like telling a story to a friend: character, situation, conflict, resolution. Must be concrete and make the reader visualize and feel 'oh, so THAT's what it means!' Use your OWN original examples, not the book's exact stories.",
                "vis_description": "Visual scene description for example/story animation."
            }}
        }}
    ],
    "quote": "A short general inspirational thought inspired by the book's theme (original phrasing or common wisdom, NOT a verbatim copyrighted quote). 1-2 sentences.",
    "closing": "Final review conclusion: summarize the essence of the book in your own words, give your overall personal verdict on who should read it and why. Minimum 100 words. DO NOT reveal chapter-by-chapter content.",
    "call_to_action": "Call to subscribe, like, share, and comment. Encourage viewers to buy the full book. Write naturally and personally."
}}

IMPORTANT RULES THAT MUST BE FOLLOWED:
- Cover the book's main IDEAS in several segments. No fixed chapter count.
- Each segment "title" MUST be your OWN original core-idea / key-takeaway phrase.
- NEVER use the book's real chapter titles, NEVER quote verbatim passages.
- Each segment must be explained COMPREHENSIVELY: depth AND clarity. The key point: THE READER TRULY UNDERSTANDS after hearing your explanation.
- summary.narration: minimum 10-15 sentences, explain the concept THOROUGHLY from foundation to application, include 1-2 sentences personal perspective
- example.narration: minimum 10-15 sentences, real story or analogy that is VERY CONCRETE and relatable
- intro: minimum 150 words, make readers curious and want to keep watching
- closing: minimum 100 words, memorable conclusion with personal verdict
- quote, closing, call_to_action MUST be filled
- vis_description: detailed as if giving camera directions to an animator
- DO NOT use double quotes " inside narration text
- Output ONLY valid JSON, no other text
- Casual, warm storytelling style, like a friend enthusiastically sharing knowledge"""


def _call_ollama(prompt):
    import time
    config = load_config()
    model = config["llm"]["ollama_model"]
    url = f"{config['llm']['ollama_url']}/api/generate"
    max_tokens = config["llm"].get("ollama_options", {}).get("num_predict", 65536)
    for attempt in range(3):
        try:
            resp = requests.post(url, json={
                "model": model,
                "prompt": prompt,
                "stream": False,
                "options": {"temperature": 0.7, "num_predict": max_tokens},
            }, timeout=600)
            resp.raise_for_status()
            text = resp.json()["response"].strip()
            return text
        except requests.Timeout:
            print(f"  Timeout, retry {attempt+2}...")
        except Exception as e:
            print(f"  Error: {e}, retry {attempt+2}...")
        time.sleep(3 * (attempt + 1))

    # Semua attempt Ollama gagal → fallback berbayar (OpenRouter)
    try:
        from llm_fallback import call_openrouter
        print("  [LLM] Fallback ke OpenRouter (berbayar)...")
        return call_openrouter(prompt, max_tokens=min(max_tokens, 8192))
    except Exception as e:
        raise ValueError(f"Ollama & OpenRouter fallback gagal: {e}")


def _extract_json(s):
    s = s.strip()
    s = re.sub(r'^```(?:json)?\s*', '', s)
    s = re.sub(r'\s*```$', '', s)
    s = re.sub(r'<think>.*?</think>', '', s, flags=re.DOTALL)
    s = re.sub(r'<think>.*', '', s, flags=re.DOTALL)
    start = s.find('{')
    if start == -1:
        return s
    depth = 0
    in_str = False
    in_arr = []
    end = start
    for i in range(start, len(s)):
        ch = s[i]
        if ch == '"' and (i == 0 or s[i-1] != '\\'):
            in_str = not in_str
        if not in_str:
            if ch == '{':
                depth += 1
                in_arr.append(False)
            elif ch == '[':
                in_arr.append(True)
            elif ch == '}':
                depth -= 1
                if in_arr:
                    in_arr.pop()
                if depth == 0:
                    end = i + 1
                    break
            elif ch == ']':
                if in_arr:
                    in_arr.pop()
    if end == start:
        last_brace = s.rfind('}')
        if last_brace > start:
            end = last_brace + 1
    return s[start:end]


def _close_json(s):
    in_str = False
    stack = []
    for i, ch in enumerate(s):
        if ch == '"' and (i == 0 or s[i-1] != '\\'):
            in_str = not in_str
        if not in_str:
            if ch in '{[':
                stack.append(ch)
            elif ch == '}' and stack and stack[-1] == '{':
                stack.pop()
            elif ch == ']' and stack and stack[-1] == '[':
                stack.pop()
    if in_str:
        s += '"'
    closer = { '{': '}', '[': ']' }
    return s + ''.join(closer[ch] for ch in reversed(stack))


def _fix_json(text):
    text = re.sub(r'"(\d+)"\s*,\s*(\s*)"title"', '"number": \\1,\\2"title"', text)
    text = re.sub(r'<think>.*?</think>', '', text, flags=re.DOTALL)
    return text.strip()

def _parse_json(text):
    candidate = _extract_json(text)
    for attempt in [candidate, _fix_embedded_quotes(candidate), _close_json(candidate),
                    _fix_json(candidate), _close_json(_fix_json(candidate)),
                    _close_json(_fix_embedded_quotes(candidate)),
                    _fix_json(_fix_embedded_quotes(candidate))]:
        try:
            return json.loads(attempt)
        except json.JSONDecodeError:
            pass
    raise ValueError(f"Failed to parse JSON.\nResponse:\n{text[:800]}")


def _fix_embedded_quotes(s):
    result = []
    in_string = False
    i = 0
    while i < len(s):
        ch = s[i]
        if ch == '\\' and i + 1 < len(s):
            result.append(ch)
            result.append(s[i+1])
            i += 2
            continue
        if ch == '"':
            prev = s[i-1] if i > 0 else ''
            next_ch = s[i+1] if i + 1 < len(s) else ''
            if not in_string:
                in_string = True
                result.append(ch)
            else:
                if next_ch in ':,\n\r\t }]':
                    in_string = False
                    result.append(ch)
                else:
                    result.append('\\"')
            i += 1
        else:
            result.append(ch)
            i += 1
    return ''.join(result)


def _normalize_scene(scene, default_vis="cinematic"):
    if isinstance(scene, str):
        return {"narration": scene, "vis_description": ""}
    if "narration" not in scene:
        if "text" in scene:
            scene["narration"] = scene["text"]
        elif "description" in scene:
            scene["narration"] = scene["description"]
        else:
            scene["narration"] = ""
    if "vis_description" not in scene:
        scene["vis_description"] = ""
    return scene


def _validate_summary(data):
    if "chapters" not in data or not data["chapters"]:
        raise ValueError("Response has no chapters at all")
    for key in ["hook", "intro", "quote", "closing", "call_to_action"]:
        if key not in data or not data.get(key) or len(str(data.get(key, "")).strip()) < 5:
            data[key] = f"About {data.get('chapters', [{}])[0].get('title', 'this book')}."

    seen_titles = set()
    unique_chapters = []
    for idx, ch in enumerate(data["chapters"]):
        if "number" not in ch:
            ch["number"] = idx + 1
        title = ch.get("title", "").strip().lower()
        if not title or title in seen_titles:
            continue
        seen_titles.add(title)

        ringkasan = ch.get("summary", ch.get("ringkasan", ch.get("narration", "")))
        contoh = ch.get("example", ch.get("contoh", ringkasan))
        ch_vis = ch.pop("vis_description", "")

        nr = _normalize_scene(ringkasan, "cinematic")
        nc = _normalize_scene(contoh, "cinematic")

        r_vis = ch.pop("vis_description_summary", ch.pop("vis_description_ringkasan", "")) or ch_vis
        c_vis = ch.pop("vis_description_example", ch.pop("vis_description_contoh", "")) or ch_vis
        if r_vis and not nr.get("vis_description"):
            nr["vis_description"] = r_vis
        if c_vis and not nc.get("vis_description"):
            nc["vis_description"] = c_vis

        ch["ringkasan"] = nr
        ch["contoh"] = nc
        unique_chapters.append(ch)

    data["chapters"] = unique_chapters
    if not data["chapters"]:
        raise ValueError("All chapters duplicated after dedup")
    return data


def summarize_book(book, language="en"):
    config = load_config()
    model = config["llm"]["ollama_model"]
    print(f"  Prompt Ollama ({model})...")
    prompt = build_prompt(book, language)
    raw = _call_ollama(prompt)
    data = _parse_json(raw)
    data = _validate_summary(data)

    print(f"  {len(data['chapters'])} chapters from the book")
    return data
