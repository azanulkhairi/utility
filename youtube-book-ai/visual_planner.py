import re


SCENE_TYPES = ["broll", "illustration", "quote", "title", "outro"]

# Theme categories are defined in scene_director.py
# for context-first visual theme filtering.

KEYWORD_SCENE_MAP = {
    "buku": "broll",
    "book": "broll",
    "membaca": "broll",
    "read": "broll",
    "baca": "broll",
    "bacaan": "broll",
    "reading": "broll",
    "pustaka": "broll",
    "perpustakaan": "broll",
    "library": "broll",
    "alam": "broll",
    "nature": "broll",
    "pemandangan": "broll",
    "scenery": "broll",
    "gunung": "broll",
    "mountain": "broll",
    "sungai": "broll",
    "river": "broll",
    "pohon": "broll",
    "tree": "broll",
    "hutan": "broll",
    "forest": "broll",
    "lingkungan": "broll",
    "environment": "broll",
    "tumbuh": "broll",
    "grow": "broll",
    "tanaman": "broll",
    "plant": "broll",
    "berkembang": "broll",
    "develop": "broll",
    "orang": "broll",
    "people": "broll",
    "person": "broll",
    "manusia": "broll",
    "human": "broll",
    "sosial": "broll",
    "social": "broll",
    "hubungan": "broll",
    "relationship": "broll",
    "komunitas": "broll",
    "community": "broll",
    "keluarga": "broll",
    "family": "broll",
    "tujuan": "broll",
    "goal": "broll",
    "target": "broll",
    "sukses": "broll",
    "success": "broll",
    "prestasi": "broll",
    "achievement": "broll",
    "bintang": "broll",
    "star": "broll",
    "pikiran": "broll",
    "mind": "broll",
    "otak": "broll",
    "brain": "broll",
    "berpikir": "broll",
    "think": "broll",
    "belajar": "broll",
    "learn": "broll",
    "pahami": "broll",
    "understand": "broll",
    "rutin": "broll",
    "routine": "broll",
    "kebiasaan": "broll",
    "habit": "broll",
    "jadwal": "broll",
    "schedule": "broll",
    "waktu": "broll",
    "time": "broll",
    "disiplin": "broll",
    "discipline": "broll",
    "cahaya": "broll",
    "light": "broll",
    "lampu": "broll",
    "lamp": "broll",
    "ilmu": "broll",
    "pengetahuan": "broll",
    "knowledge": "broll",
    "inspirasi": "quote",
    "inspiration": "quote",
    "ide": "broll",
    "idea": "broll",
    "uang": "broll",
    "money": "broll",
    "bisnis": "broll",
    "business": "broll",
    "keuangan": "broll",
    "finance": "broll",
    "investasi": "broll",
    "investment": "broll",
    "kaya": "broll",
    "rich": "broll",
    "karir": "broll",
    "career": "broll",
    "cinta": "broll",
    "love": "broll",
    "hati": "broll",
    "heart": "broll",
    "emosi": "broll",
    "emotion": "broll",
    "semangat": "broll",
    "spirit": "broll",
    "motivasi": "broll",
    "motivation": "broll",
}

ASSET_KEYWORDS = [
    "orang", "people", "manusia", "human", "keluarga", "family", "anak", "child", "teman", "friend", "siswa", "student", "mahasiswa", "college student",
    "kantor", "office", "rumah", "house", "sekolah", "school", "perpustakaan", "library", "kafe", "cafe", "kota", "city", "alam", "nature",
    "gunung", "mountain", "pantai", "beach", "hutan", "forest", "sawah", "rice field", "taman", "park", "pohon", "tree", "bunga", "flower",
    "membaca", "read", "belajar", "learn", "buku", "book", "tulisan", "writing", "menulis", "write", "diskusi", "discussion",
    "rapat", "meeting", "kerja", "work", "komputer", "computer", "teknologi", "technology", "handphone", "phone", "laptop", "laptop",
    "olahraga", "exercise", "lari", "run", "sepeda", "bicycle", "jalan", "walk", "kendaraan", "vehicle", "mobil", "car",
    "uang", "money", "bisnis", "business", "keuangan", "finance", "investasi", "investment", "grafik", "chart", "data", "data",
    "kebiasaan", "habit", "rutin", "routine", "jadwal", "schedule", "target", "target", "tujuan", "goal", "prestasi", "achievement",
    "cahaya", "light", "lilin", "candle", "senja", "dusk", "pagi", "morning", "malam", "night", "bintang", "star", "awan", "cloud",
    "kopi", "coffee", "minum", "drink", "makan", "eat", "sayur", "vegetable", "buah", "fruit", "sehat", "healthy",
    "tersenyum", "smile", "tertawa", "laugh", "semangat", "spirit", "sukses", "success", "bahagia", "happy",
    "otak", "brain", "pikiran", "mind", "ide", "idea", "kreatif", "creative", "imajinasi", "imagination",
    "musik", "music", "alat musik", "musical instrument", "gitar", "guitar", "lukisan", "painting", "warna", "color",
    "air", "water", "sungai", "river", "danau", "lake", "laut", "sea", "hujan", "rain",
    "abstrak", "abstract", "latar belakang", "background", "geometris", "geometric",
]

SUBJECT_KEYWORDS = {
    "orang": "seorang",
    "person": "a person",
    "manusia": "seorang",
    "human": "a human",
    "seseorang": "seseorang",
    "someone": "someone",
    "pembaca": "seorang pembaca",
    "reader": "a reader",
    "siswa": "seorang siswa",
    "student": "a student",
    "mahasiswa": "seorang mahasiswa",
    "college student": "a college student",
    "profesional": "seorang profesional",
    "professional": "a professional",
    "pemimpin": "seorang pemimpin",
    "leader": "a leader",
    "petani": "seorang petani",
    "farmer": "a farmer",
    "pedagang": "seorang pedagang",
    "merchant": "a merchant",
    "penulis": "seorang penulis",
    "writer": "a writer",
}

LOCATION_KEYWORDS = {
    "perpustakaan": "perpustakaan",
    "library": "library",
    "kantor": "kantor",
    "office": "office",
    "rumah": "rumah",
    "house": "house",
    "kamar": "kamar",
    "room": "room",
    "ruang": "ruang",
    "space": "space",
    "gedung": "gedung perkantoran",
    "building": "office building",
    "sekolah": "sekolah",
    "school": "school",
    "kampus": "kampus",
    "campus": "campus",
    "pasar": "pasar",
    "market": "market",
    "taman": "taman",
    "park": "park",
    "kota": "perkotaan",
    "city": "urban",
    "desa": "pedesaan",
    "village": "rural",
    "gunung": "gunung",
    "mountain": "mountain",
    "pantai": "pantai",
    "beach": "beach",
    "hutan": "hutan",
    "forest": "forest",
    "sawah": "sawah",
    "rice field": "rice field",
    "lapangan": "lapangan",
    "field": "field",
    "jalan": "jalan",
    "street": "street",
    "kafe": "kafe",
    "cafe": "cafe",
}

CAMERA_KEYWORDS = {
    "close-up": "close-up",
    "close up": "close-up",
    "dekat": "close-up",
    "close": "close-up",
    "detail": "extreme-close-up",
    "extreme close-up": "extreme-close-up",
    "medium": "medium",
    "wide": "wide",
    "lebar": "wide",
    "pemandangan": "wide",
    "landscape": "wide",
    "panorama": "wide",
    "sudut": "low-angle",
    "angle": "low-angle",
    "low angle": "low-angle",
    "bird": "high-angle",
    "bird eye": "high-angle",
    "high angle": "high-angle",
    "atas": "high-angle",
    "top": "high-angle",
    "jauh": "wide",
    "far": "wide",
}

LIGHTING_KEYWORDS = {
    "pagi": "warm morning",
    "morning": "warm morning",
    "siang": "bright daylight",
    "afternoon": "bright daylight",
    "sore": "golden hour",
    "evening": "golden hour",
    "malam": "dim night",
    "night": "dim night",
    "hangat": "warm",
    "warm": "warm",
    "terang": "bright",
    "bright": "bright",
    "gelap": "dim",
    "remang": "dim",
    "dim": "dim",
    "senja": "golden hour",
    "dusk": "golden hour",
    "matahari": "bright daylight",
    "sun": "bright daylight",
    "cahaya": "warm",
    "light": "warm",
    "lampu": "artificial warm",
    "lamp": "artificial warm",
    "kilau": "bright",
    "shine": "bright",
}

MOOD_KEYWORDS = {
    "tenang": "calm",
    "calm": "calm",
    "damai": "peaceful",
    "peaceful": "peaceful",
    "semangat": "energetic",
    "bersemangat": "energetic",
    "energetic": "energetic",
    "inspiratif": "inspirational",
    "inspirational": "inspirational",
    "mengharukan": "emotional",
    "emotional": "emotional",
    "sedih": "melancholic",
    "melancholic": "melancholic",
    "gembira": "joyful",
    "senang": "joyful",
    "bahagia": "joyful",
    "riang": "joyful",
    "joyful": "joyful",
    "serius": "serious",
    "serious": "serious",
    "fokus": "focused",
    "khusyuk": "focused",
    "focused": "focused",
    "santai": "relaxed",
    "relaxed": "relaxed",
    "optimis": "hopeful",
    "harapan": "hopeful",
    "hopeful": "hopeful",
}


class ScenePlan:
    def __init__(self, scene_type="illustration", subject="", location="",
                 camera="medium", lighting="warm", mood="neutral",
                 duration=5.0, keywords=None, text_overlay=True,
                 text_content=""):
        self.scene_type = scene_type
        self.subject = subject
        self.location = location
        self.camera = camera
        self.lighting = lighting
        self.mood = mood
        self.duration = duration
        self.keywords = keywords or []
        self.text_overlay = text_overlay
        self.text_content = text_content
        # Scene Director richness fields (set dynamically)
        self.visual_theme = "nature"
        self.composition = "wide_landscape"
        self.color_palette = "warm_orange"
        self.atmosphere = "sunny"
        self.camera_movement = "static"
        self.character_action = "standing"
        self.transition = "crossfade"
        self.motion_effect = "none"
        self.is_indoor = False
        self.theme_objects = []

    def to_dict(self):
        return {
            "scene_type": self.scene_type,
            "subject": self.subject,
            "location": self.location,
            "camera": self.camera,
            "lighting": self.lighting,
            "mood": self.mood,
            "duration": self.duration,
            "keywords": self.keywords,
            "text_overlay": self.text_overlay,
            "text_content": self.text_content,
            "visual_theme": self.visual_theme,
            "composition": self.composition,
            "color_palette": self.color_palette,
            "atmosphere": self.atmosphere,
            "camera_movement": self.camera_movement,
            "character_action": self.character_action,
            "transition": self.transition,
            "motion_effect": self.motion_effect,
            "is_indoor": self.is_indoor,
            "theme_objects": self.theme_objects,
        }


def _extract_keywords(text):
    text_lower = text.lower()
    found = []
    for keyword in sorted(KEYWORD_SCENE_MAP, key=len, reverse=True):
        if keyword in text_lower and keyword not in found:
            found.append(keyword)
    for keyword in ASSET_KEYWORDS:
        if keyword in text_lower and keyword not in found:
            found.append(keyword)
    if not found and text_lower:
        words = re.findall(r'\w+', text_lower)
        found = [w for w in words if len(w) > 3][:5]
    return found[:10]


def _infer_scene_type(keywords, text, duration):
    text_lower = text.lower()

    for kw in keywords:
        mapped = KEYWORD_SCENE_MAP.get(kw)
        if mapped:
            if mapped == "broll":
                return "broll"
            if mapped == "quote":
                return "quote"

    return "broll"


def _extract_property(text, keyword_map):
    text_lower = text.lower()
    for pattern, value in keyword_map.items():
        if pattern in text_lower:
            return value
    return ""


def _infer_camera(text, keywords):
    cam = _extract_property(text, CAMERA_KEYWORDS)
    if cam:
        return cam

    for kw in keywords:
        word_count = len(text.split())
        if word_count > 15:
            return "medium"
    return "medium"


def plan_scene(narration, vis_description, duration=None):
    text = f"{vis_description} {narration}"
    keywords = _extract_keywords(text)
    scene_type = _infer_scene_type(keywords, text, duration)
    subject = _extract_property(text, SUBJECT_KEYWORDS) or keywords[0] if keywords else ""
    location = _extract_property(text, LOCATION_KEYWORDS)
    camera = _infer_camera(text, keywords)
    lighting = _extract_property(text, LIGHTING_KEYWORDS) or "warm"
    mood = _extract_property(text, MOOD_KEYWORDS) or "neutral"

    narration_short = narration[:200] if len(narration) > 200 else narration

    return ScenePlan(
        scene_type=scene_type,
        subject=subject,
        location=location,
        camera=camera,
        lighting=lighting,
        mood=mood,
        duration=duration or 5.0,
        keywords=keywords,
        text_overlay=False,
        text_content=narration_short,
    )


def plan_title(book_title, book_author, duration=None):
    return ScenePlan(
        scene_type="title",
        subject=book_title,
        location="",
        camera="medium",
        lighting="warm",
        mood="inspirational",
        duration=duration or 5.0,
        keywords=[book_title, book_author, "buku"],
        text_overlay=True,
        text_content=f"{book_title}\noleh {book_author}",
    )


def plan_quote(quote_text, duration=None):
    return ScenePlan(
        scene_type="quote",
        subject="",
        location="",
        camera="close-up",
        lighting="warm",
        mood="inspirational",
        duration=duration or 5.0,
        keywords=["kutipan", "quote"],
        text_overlay=True,
        text_content=quote_text,
    )


def plan_outro(closing, cta, duration=None):
    return ScenePlan(
        scene_type="outro",
        subject="",
        location="",
        camera="medium",
        lighting="warm",
        mood="hopeful",
        duration=duration or 5.0,
        keywords=["subscribe", "outro"],
        text_overlay=True,
        text_content=f"{closing}\n\n{cta}",
    )
