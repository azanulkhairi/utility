"""
Scene Director — Context-first visual composition engine.
1. Filter tema berdasarkan konteks narasi (bukan acak)
2. Variasi komposisi, palette, kamera, atmosfer, karakter
3. Anti-repetisi: re-roll bila kombinasi sama dalam 10 scene terakhir
"""

import random
from visual_planner import plan_scene, plan_title, plan_quote, plan_outro, ScenePlan
from renderers import get_renderer


# ═══════════════════════════════════════════════════════════════════════════════
#  CONTEXT-FIRST THEME LIBRARY — 36 tema dikelompokkan dalam 7 kategori
# ═══════════════════════════════════════════════════════════════════════════════

VISUAL_THEMES = [
    "library", "office", "cafe", "classroom", "bedroom", "workspace",
    "nature", "mountain", "forest", "river", "beach", "desert", "snow",
    "city", "night_city", "street", "park", "garden",
    "temple", "japanese_room", "traditional_village", "modern_house", "farm",
    "airport", "train_station", "subway", "rooftop",
    "museum", "laboratory", "startup_office", "university", "book_store",
    "gym", "hospital",
    "sky", "sunset", "space", "technology_grid", "financial_dashboard", "abstract",
]

THEME_CATEGORIES = {
    "tech_business": {
        "keywords": [
            "technology", "business", "innovation", "digital", "software",
            "data", "algorithm", "startup", "company", "corporate",
            "finance", "market", "professional", "career", "productivity",
            "efficiency", "system", "process", "management", "strategy",
            "analytics", "revenue", "growth", "scale", "investor",
        ],
        "themes": [
            "office", "startup_office", "workspace", "technology_grid",
            "financial_dashboard", "laboratory", "library",
        ],
    },
    "calm_philosophy": {
        "keywords": [
            "calm", "peace", "philosophy", "zen", "meditation", "mindful",
            "wisdom", "reflection", "inner", "soul", "spiritual", "harmony",
            "balance", "serenity", "stillness", "quiet", "contemplation",
            "deep", "meaning", "purpose", "mind", "consciousness",
        ],
        "themes": [
            "temple", "japanese_room", "nature", "sunset", "garden",
            "mountain", "river", "sky", "forest", "abstract",
        ],
    },
    "learning_education": {
        "keywords": [
            "learn", "study", "read", "education", "school", "knowledge",
            "book", "lesson", "teach", "class", "student", "teacher",
            "training", "skill", "practice", "understand", "comprehend",
            "research", "course", "curriculum", "academic", "literature",
        ],
        "themes": [
            "library", "classroom", "university", "book_store", "museum",
            "bedroom", "workspace", "cafe",
        ],
    },
    "social_life": {
        "keywords": [
            "friend", "family", "community", "together", "social",
            "relationship", "connect", "talk", "conversation", "gathering",
            "celebration", "people", "neighbor", "collaboration", "team",
            "support", "belong", "interact", "network", "relationship",
        ],
        "themes": [
            "cafe", "park", "street", "city", "rooftop", "modern_house",
            "traditional_village", "garden", "beach",
        ],
    },
    "travel_adventure": {
        "keywords": [
            "travel", "journey", "adventure", "explore", "discover",
            "wander", "trip", "voyage", "destination", "foreign",
            "culture", "experience", "road", "path", "wanderlust",
            "world", "global", "exotic", "commute", "migration",
        ],
        "themes": [
            "airport", "train_station", "subway", "beach", "desert",
            "snow", "mountain", "city", "street", "rooftop",
        ],
    },
    "health_fitness": {
        "keywords": [
            "health", "fitness", "exercise", "workout", "sport",
            "wellness", "diet", "nutrition", "strength", "energy",
            "run", "yoga", "active", "body", "medical", "heal",
            "therapy", "recovery", "sleep", "rest", "self-care",
        ],
        "themes": [
            "gym", "hospital", "park", "nature", "garden",
            "beach", "mountain", "bedroom",
        ],
    },
    "nature_outdoor": {
        "keywords": [
            "nature", "outdoor", "green", "environment", "landscape",
            "scenery", "weather", "season", "climate", "earth",
            "planet", "wildlife", "conservation", "organic", "natural",
        ],
        "themes": [
            "nature", "mountain", "forest", "river", "beach", "desert",
            "snow", "park", "garden", "sky", "sunset", "farm",
        ],
    },
}

# Keyword tema individual (fallback bila kategori tidak cocok)
THEME_KEYWORDS = {
    "library": ["library", "bookshelf", "book", "read", "reading", "study", "learn", "literature"],
    "book_store": ["bookstore", "book shop", "novel", "buy book"],
    "office": ["office", "work", "meeting", "corporate", "business", "career", "professional", "colleague"],
    "startup_office": ["startup", "innovation", "creative", "tech", "entrepreneur", "disrupt"],
    "cafe": ["cafe", "coffee", "discussion", "chat", "talk", "meet", "relax"],
    "classroom": ["classroom", "school", "student", "teacher", "lesson", "class", "education", "lecture"],
    "university": ["university", "college", "campus", "academic", "diploma"],
    "bedroom": ["bedroom", "sleep", "rest", "dream", "night", "morning routine", "awaken"],
    "workspace": ["workspace", "desk", "laptop", "computer", "focus", "productivity", "concentrate"],
    "nature": ["nature", "landscape", "scenery", "environment", "green", "wilderness"],
    "mountain": ["mountain", "hill", "peak", "summit", "climb", "elevation", "highland"],
    "forest": ["forest", "tree", "wood", "jungle", "wild", "canopy"],
    "river": ["river", "water", "stream", "flow", "bridge", "current"],
    "beach": ["beach", "ocean", "sea", "wave", "sand", "coast", "shore", "seaside"],
    "desert": ["desert", "sand", "dry", "arid", "oasis", "cactus", "dune"],
    "snow": ["snow", "winter", "cold", "ice", "freeze", "blizzard"],
    "city": ["city", "urban", "town", "downtown", "skyscraper", "modern life", "metropolis"],
    "night_city": ["night city", "neon", "nightlife", "evening", "city lights"],
    "street": ["street", "road", "sidewalk", "path", "alley", "avenue"],
    "park": ["park", "recreation", "bench", "pond", "playground", "relaxation"],
    "garden": ["garden", "flower", "bloom", "plant", "butterfly", "hedge"],
    "temple": ["temple", "shrine", "spiritual", "meditation", "zen", "traditional", "sacred"],
    "japanese_room": ["japanese", "tatami", "minimal", "zen", "rice paper", "traditional japan"],
    "traditional_village": ["village", "rural", "countryside", "kampung", "traditional life"],
    "modern_house": ["house", "home", "modern", "living", "residence", "suburban"],
    "farm": ["farm", "agriculture", "harvest", "field", "animal", "rural life", "ranch"],
    "airport": ["airport", "flight", "travel", "journey", "plane", "terminal"],
    "train_station": ["train", "station", "railway", "commute", "railroad"],
    "subway": ["subway", "metro", "underground", "transit", "tube"],
    "rooftop": ["rooftop", "roof", "balcony", "terrace", "view", "skyline"],
    "museum": ["museum", "art", "exhibition", "gallery", "culture", "history"],
    "laboratory": ["laboratory", "lab", "science", "research", "experiment", "scientist"],
    "gym": ["gym", "exercise", "fitness", "workout", "sport", "training", "athlete"],
    "hospital": ["hospital", "health", "medical", "healing", "patient", "clinic"],
    "sky": ["sky", "cloud", "weather", "atmosphere", "above"],
    "sunset": ["sunset", "dusk", "golden hour", "evening sky", "twilight", "horizon"],
    "space": ["space", "universe", "galaxy", "star", "planet", "cosmic", "astronomy"],
    "technology_grid": ["technology", "digital", "code", "data", "network", "server", "tech"],
    "financial_dashboard": ["finance", "market", "stock", "chart", "revenue", "profit", "data"],
    "abstract": ["abstract", "idea", "concept", "thought", "imagination", "mind", "creative"],
}


# ═══════════════════════════════════════════════════════════════════════════════
#  VARIATION POOLS
# ═══════════════════════════════════════════════════════════════════════════════

COMPOSITION_TYPES = [
    "wide_landscape", "close_up", "medium_shot", "top_view",
    "isometric", "low_angle", "high_angle", "rule_of_third", "asymmetric",
]

COLOR_PALETTES = [
    "warm_orange", "cold_blue", "vintage", "pastel", "earth_tone",
    "dark_theme", "monochrome", "autumn", "spring", "cyberpunk",
    "minimal_white", "cream", "nordic", "golden_hour", "sunset",
    "night", "neon", "studio_lighting", "soft_gray", "japanese_style",
]

ATMOSPHERES = [
    "sunny", "cloudy", "fog", "rain", "snow",
    "morning", "golden_hour", "sunset", "night", "moonlight",
    "windy", "storm", "indoor_warm", "indoor_cool", "studio_lighting",
]

CAMERA_MOVEMENTS = [
    "slow_push_in", "push_out", "pan_left", "pan_right",
    "tilt_up", "tilt_down", "orbit", "drift", "zoom_in", "zoom_out",
    "crane_up", "crane_down", "static",
]

CHARACTER_ACTIONS = [
    "walking", "reading", "thinking", "writing", "drinking_coffee",
    "using_laptop", "looking_outside", "talking", "teaching",
    "meditating", "exercising", "standing", "sitting",
    "pointing", "listening", "typing", "gardening",
]

TRANSITIONS = [
    "crossfade", "blur", "film_burn", "light_leak",
    "slide_right", "slide_left", "slide_up", "slide_down",
    "zoom_in", "zoom_out", "fade_through_white", "fade_through_black",
]

MOTION_EFFECTS = [
    "none", "floating_leaves", "moving_clouds", "birds",
    "dust", "particles", "rain", "snow", "fog",
    "light_rays", "fireflies", "falling_petals", "water_ripple", "wind",
]


# ═══════════════════════════════════════════════════════════════════════════════
#  CONTEXT-FIRST THEME SELECTOR
# ═══════════════════════════════════════════════════════════════════════════════

def _match_theme(narration, vis_description):
    """
    Context-first theme matching:
    1. Score setiap kategori berdasarkan keyword di narration
    2. Pilih kategori dengan score tertinggi
    3. Ambil tema acak dari kategori tersebut
    4. Jika tidak ada kategori cocok, gunakan entire theme pool
    """
    text = (narration + " " + vis_description).lower()

    # Step 1: Score categories
    category_scores = {}
    for cat_name, cat_data in THEME_CATEGORIES.items():
        score = sum(1 for kw in cat_data["keywords"] if kw.lower() in text)
        if score > 0:
            category_scores[cat_name] = score

    # Step 2: Pick best category or fallback to all themes
    if category_scores:
        best_cat = max(category_scores, key=category_scores.get)
        pool = THEME_CATEGORIES[best_cat]["themes"]
    else:
        pool = VISUAL_THEMES

    # Step 3: Within selected pool, refine with individual theme keywords
    individual_scores = {}
    for theme in pool:
        kw_list = THEME_KEYWORDS.get(theme, [])
        score = sum(1 for kw in kw_list if kw.lower() in text)
        if score > 0:
            individual_scores[theme] = score

    if individual_scores:
        max_scr = max(individual_scores.values())
        best_themes = [t for t, s in individual_scores.items() if s == max_scr]
        return random.choice(best_themes)

    # Step 4: Random fallback from pool
    return random.choice(pool)


# ═══════════════════════════════════════════════════════════════════════════════
#  SCENE DIRECTOR — variation engine + anti-repetisi
# ═══════════════════════════════════════════════════════════════════════════════

class SceneDirector:
    """
    Orchestrates visual variety:
    - Context-first theme filtering via _match_theme()
    - Variation engine populates composition / palette / camera / atmosphere
    - Anti-repetition validates against last 10 scenes; re-rolls on conflict
    """

    def __init__(self):
        self._history = []
        self._scene_count = 0

    # ── Public render entry points ─────────────────────────────────────────

    def render_scene(self, narration, vis_description, audio_path,
                     output_dir, duration, chapter_num=None,
                     total_chapters=None):
        plan = plan_scene(narration, vis_description, duration)
        plan = self._build_rich_plan(plan, narration, vis_description)
        plan = self._apply_anti_repetition(plan)
        plan = self._add_chapter_context(plan, chapter_num, total_chapters)

        renderer = get_renderer(plan.scene_type)
        video_path = renderer.render(
            plan, audio_path, output_dir, duration,
            scene_index=self._scene_count,
            narration=narration,
        )
        self._record(plan)
        return video_path

    def render_intro(self, book_title, book_author, audio_path,
                      output_dir, duration):
        plan = self._make_title_plan(book_title, book_author, duration)
        renderer = get_renderer("title")
        video_path = renderer.render(
            plan, audio_path, output_dir, duration,
            scene_index=self._scene_count,
        )
        self._record(plan)
        return video_path

    def _make_title_plan(self, book_title, book_author, duration):
        plan = plan_title(book_title, book_author, duration)
        plan.visual_theme = "library"
        plan.composition = "wide_landscape"
        plan.color_palette = "warm_orange"
        plan.atmosphere = "indoor_warm"
        plan.camera_movement = "slow_push_in"
        plan.character_action = "reading"
        plan.motion_effect = "particles"
        plan.text_content = book_title
        plan.vis_description = f"{book_title} book on a desk, cozy reading room"
        return plan

    def render_chapter(self, chapter, audio_path, output_dir,
                       duration, total_chapters=8):
        text = f"{chapter['title']}"
        plan = ScenePlan(
            scene_type="chapter",
            subject=chapter["title"],
            location="",
            camera="medium",
            lighting="warm",
            mood="focused",
            duration=duration,
            keywords=[chapter["title"], f"lesson {chapter['number']}"],
            text_overlay=True,
            text_content=text,
        )
        from renderers.chapter import ChapterRenderer
        renderer = ChapterRenderer()
        video_path = renderer.render(
            plan, audio_path, output_dir, duration,
            scene_index=self._scene_count,
        )
        self._record(plan)
        return video_path

    def render_quote(self, quote_text, audio_path, output_dir, duration):
        plan = plan_quote(quote_text, duration)
        renderer = get_renderer("quote")
        video_path = renderer.render(
            plan, audio_path, output_dir, duration,
            scene_index=self._scene_count,
        )
        self._record(plan)
        return video_path

    def render_outro(self, closing_text, cta_text, audio_path,
                     output_dir, duration):
        plan = plan_outro(closing_text, cta_text, duration)
        renderer = get_renderer("outro")
        video_path = renderer.render(
            plan, audio_path, output_dir, duration,
            scene_index=self._scene_count,
        )
        self._record(plan)
        return video_path

    # ── Variation engine ───────────────────────────────────────────────────

    def _build_rich_plan(self, plan, narration, vis_description):
        """Populate plan with theme, composition, palette, camera, etc."""
        theme = _match_theme(narration, vis_description)

        composition = self._pick_fresh(COMPOSITION_TYPES,
                                       self._last("composition"))
        palette = self._pick_fresh(COLOR_PALETTES, self._last("palette"))
        atmosphere = self._pick_fresh(ATMOSPHERES, self._last("atmosphere"))
        camera_movement = self._pick_fresh(CAMERA_MOVEMENTS,
                                           self._last("camera_movement"))
        character_action = random.choice(CHARACTER_ACTIONS)
        transition = self._pick_fresh(TRANSITIONS, self._last("transition"))
        motion_effect = random.choice(MOTION_EFFECTS)

        plan.visual_theme = theme
        plan.composition = composition
        plan.color_palette = palette
        plan.atmosphere = atmosphere
        plan.camera_movement = camera_movement
        plan.character_action = character_action
        plan.transition = transition
        plan.motion_effect = motion_effect
        plan.is_indoor = theme in {
            "library", "office", "cafe", "classroom", "bedroom", "workspace",
            "airport", "train_station", "subway", "museum", "laboratory",
            "startup_office", "book_store", "gym", "hospital",
            "japanese_room",
        }
        plan.theme_objects = THEME_OBJECTS.get(theme, [])

        # Derive legacy fields from new params
        plan.camera = composition  # camera tag for compositor
        plan.location = "indoor" if plan.is_indoor else "outdoor"

        if palette in ("night", "dark_theme", "cyberpunk", "neon"):
            plan.lighting = "dim"
        elif palette in ("golden_hour", "sunset", "warm_orange", "autumn"):
            plan.lighting = "warm"
        elif palette in ("cold_blue", "nordic", "monochrome"):
            plan.lighting = "cool"
        else:
            plan.lighting = "neutral"

        return plan

    # ── Anti-repetition with re-roll ───────────────────────────────────────

    def _apply_anti_repetition(self, plan, max_rerolls=5):
        """
        Validasi kombinasi terhadap 10 scene terakhir.
        Konflik: (theme + composition) duplikat ATAU (theme + palette) duplikat
        dalam history (terutama 2 scene berturut-turut).
        """
        recent = self._history[-10:] if len(self._history) >= 10 else self._history
        rerolls = 0

        while rerolls < max_rerolls:
            # Cek konflik terhadap history
            conflict = False
            consecutive_same = 0
            for i, entry in enumerate(recent):
                same_theme = plan.visual_theme == entry["theme"]
                same_composition = plan.composition == entry["composition"]
                same_palette = plan.color_palette == entry["palette"]

                # Konflik: (theme + composition) atau (theme + palette) sama
                if same_theme and (same_composition or same_palette):
                    conflict = True
                    # Cek apakah ini 2 berturut-turut
                    if i >= len(recent) - 2:
                        consecutive_same += 1

            # Jika tidak ada konflik atau hanya minor → break
            if not conflict:
                break

            # Re-roll attribute yang bermasalah
            if consecutive_same >= 1:
                # Konflik ketat — ganti theme juga
                plan.visual_theme = self._pick_fresh(
                    VISUAL_THEMES, plan.visual_theme)
                plan.composition = self._pick_fresh(
                    COMPOSITION_TYPES, plan.composition)
                plan.color_palette = self._pick_fresh(
                    COLOR_PALETTES, plan.color_palette)
                plan.camera_movement = self._pick_fresh(
                    CAMERA_MOVEMENTS, plan.camera_movement)
            else:
                # Konflik ringan — ganti composition & palette saja
                plan.composition = self._pick_fresh(
                    COMPOSITION_TYPES, plan.composition)
                plan.color_palette = self._pick_fresh(
                    COLOR_PALETTES, plan.color_palette)

            rerolls += 1

        return plan

    # ── Helpers ────────────────────────────────────────────────────────────

    def _pick_fresh(self, pool, avoid):
        """Pick item from pool avoiding the given value if possible."""
        available = [x for x in pool if x != avoid]
        return random.choice(available if available else pool)

    def _last(self, key):
        """Return last used value for key from history tail."""
        if not self._history:
            return None
        return self._history[-1].get(key)

    def _add_chapter_context(self, plan, chapter_num, total_chapters):
        return plan

    def _record(self, plan):
        """Simpan metadata scene ke history."""
        entry = {
            "theme": getattr(plan, "visual_theme", "unknown"),
            "composition": getattr(plan, "composition", "medium"),
            "palette": getattr(plan, "color_palette", "warm"),
            "camera_movement": getattr(plan, "camera_movement", "static"),
            "transition": getattr(plan, "transition", "crossfade"),
        }
        self._history.append(entry)
        self._scene_count += 1

    def get_transition(self):
        last = self._last("transition")
        available = [t for t in TRANSITIONS if t != last]
        return random.choice(available if available else TRANSITIONS)

    def reset(self):
        self._history.clear()
        self._scene_count = 0


# ═══════════════════════════════════════════════════════════════════════════════
#  OBJECT SETS — dekorasi dinamis per tema
# ═══════════════════════════════════════════════════════════════════════════════

THEME_OBJECTS = {
    "library":       ["bookshelf", "book", "reading chair", "lamp", "desk", "window", "clock"],
    "office":        ["desk", "computer", "chair", "whiteboard", "plant", "window", "coffee cup"],
    "cafe":          ["table", "chair", "coffee cup", "book", "laptop", "plant", "menu board"],
    "classroom":     ["desk", "chair", "blackboard", "clock", "window", "book", "globe"],
    "bedroom":       ["bed", "lamp", "window", "poster", "wardrobe", "rug", "clock"],
    "workspace":     ["desk", "monitor", "chair", "shelf", "plant", "lamp", "notebook"],
    "nature":        ["tree", "flower", "grass", "mountain", "cloud", "river", "bird"],
    "mountain":      ["mountain", "snow", "pine tree", "cloud", "bird", "sky", "eagle"],
    "forest":        ["tree", "moss", "fern", "mushroom", "deer", "path", "stream"],
    "river":         ["river", "boat", "bridge", "reed", "tree", "stone", "fish"],
    "beach":         ["sand", "umbrella", "palm tree", "shell", "wave", "towel", "starfish"],
    "desert":        ["sand dune", "cactus", "sun", "skull", "oasis", "rock", "lizard"],
    "snow":          ["snow", "pine tree", "cabin", "chimney", "snowman", "fence", "sledge"],
    "city":          ["building", "street lamp", "car", "sign", "tree", "sidewalk", "bench"],
    "night_city":    ["neon sign", "building", "street lamp", "star", "moon", "car", "taxi"],
    "street":        ["building", "street lamp", "bench", "tree", "sign", "car", "bicycle"],
    "park":          ["bench", "tree", "pond", "duck", "flower", "path", "fountain"],
    "garden":        ["flower", "fountain", "bench", "hedge", "butterfly", "tree", "statue"],
    "temple":        ["pagoda", "lantern", "pillar", "statue", "gate", "stone", "incense"],
    "japanese_room": ["tatami", "shoji", "cushion", "scroll", "ikebana", "tea set", "bonsai"],
    "traditional_village": ["house", "fence", "well", "path", "tree", "farm animal", "cart"],
    "modern_house":  ["house", "garden", "fence", "garage", "tree", "path", "mailbox"],
    "farm":          ["barn", "fence", "tractor", "hay", "windmill", "animal", "field"],
    "airport":       ["departure board", "chair", "window", "plane", "counter", "sign", "luggage"],
    "train_station": ["train", "bench", "clock", "track", "roof", "sign", "ticket machine"],
    "subway":        ["seat", "handrail", "map", "door", "light", "sign", "advertisement"],
    "rooftop":       ["chair", "table", "umbrella", "plant", "railing", "city view", "lantern"],
    "museum":        ["painting", "pedestal", "rope", "spotlight", "sign", "bench", "sculpture"],
    "laboratory":    ["test tube", "microscope", "shelf", "computer", "bottle", "desk", "beaker"],
    "startup_office": ["standing desk", "bean bag", "whiteboard", "window", "plant", "laptop", "fridge"],
    "university":    ["building", "fountain", "bench", "tree", "path", "sign", "bicycle rack"],
    "book_store":    ["bookshelf", "table", "reading chair", "lamp", "display", "window", "reading nook"],
    "gym":           ["treadmill", "weight", "mat", "mirror", "clock", "dumbbell", "water cooler"],
    "hospital":      ["bed", "monitor", "window", "chair", "flower", "curtain", "iv stand"],
    "sky":           ["cloud", "sun", "bird", "balloon", "rainbow", "airplane", "kite"],
    "sunset":        ["sun", "cloud", "silhouette", "bird", "horizon", "boat", "tree silhouette"],
    "space":         ["planet", "star", "rocket", "satellite", "nebula", "moon", "galaxy"],
    "technology_grid": ["server", "data stream", "circuit", "grid", "code", "hologram", "terminal"],
    "financial_dashboard": ["chart", "graph", "data", "screen", "keyboard", "numbers", "report"],
    "abstract":      ["circle", "line", "shape", "dot", "wave", "gradient", "curve"],
}
