from scene_director import SceneDirector


_director = SceneDirector()

# ── ADVANCED MODE ──────────────────────────────────────────────────────────────
# Set True untuk pakai renderer "advanced" (parallax + kinetic + SDXL latar gratis).
# Render scene pakai AdvancedIllustrationRenderer dan generate latar via SDXL lokal.
_ENABLE_ADVANCED = False
_USE_SDXL_BACKGROUND = False


def enable_advanced(enabled=True, sdxl_background=False):
    global _ENABLE_ADVANCED, _USE_SDXL_BACKGROUND
    _ENABLE_ADVANCED = enabled
    _USE_SDXL_BACKGROUND = sdxl_background
    if enabled:
        try:
            from renderers.advanced import use_sdxl, use_cartoon
            use_sdxl(sdxl_background)
            use_cartoon(sdxl_background)
        except Exception:
            pass


def render_intro(book_title, book_author, audio_path, rms_values, output_dir, duration):
    if _ENABLE_ADVANCED:
        plan = _director._make_title_plan(book_title, book_author, duration)
        return _render_advanced(plan, audio_path, output_dir, duration, 0, book_title)
    return _director.render_intro(book_title, book_author, audio_path, output_dir, duration)


def render_chapter(chapter, output_dir, duration, total=8):
    if _ENABLE_ADVANCED:
        from visual_planner import ScenePlan
        plan = ScenePlan(
            scene_type="chapter", subject=chapter["title"], location="",
            camera="medium", lighting="warm", mood="focused", duration=duration,
            keywords=[chapter["title"], f"chapter {chapter['number']}"],
            text_overlay=True, text_content=f"Chapter {chapter['number']}: {chapter['title']}",
        )
        plan.visual_theme = "library"
        plan.composition = "medium_shot"
        plan.color_palette = "warm_orange"
        plan.atmosphere = "indoor_warm"
        plan.camera_movement = "slow_push_in"
        plan.character_action = "reading"
        plan.motion_effect = "particles"
        plan.vis_description = chapter.get("title", "")
        return _render_advanced(plan, None, output_dir, duration, chapter["number"], chapter["title"])
    return _director.render_chapter(chapter, None, output_dir, duration, total)


def render_visualization(vis_type, audio_path, rms_values, output_dir, duration, description="", chapter_num=None, total_chapters=None, narration="", scene_index=None):
    if _ENABLE_ADVANCED:
        from visual_planner import plan_scene
        plan = plan_scene(narration, description, duration)
        plan.vis_description = narration or description
        plan.text_content = ""
        from scene_director import _match_theme, THEME_CATEGORIES
        theme = _match_theme(narration, description)
        import random
        plan.visual_theme = theme
        plan.composition = random.choice(["wide_landscape", "medium_shot", "rule_of_third", "low_angle"])
        plan.color_palette = random.choice(["warm_orange", "golden_hour", "autumn", "earth_tone", "cold_blue", "cream"])
        plan.atmosphere = random.choice(["sunny", "golden_hour", "morning", "cloudy", "indoor_warm"])
        plan.camera_movement = random.choice(["slow_push_in", "drift", "pan_left", "orbit", "crane_up"])
        plan.character_action = random.choice(["walking", "thinking", "reading", "using_laptop", "talking"])
        plan.motion_effect = random.choice(["floating_leaves", "particles", "fireflies", "light_rays", "none"])
        if scene_index is None:
            scene_index = chapter_num or 0
        return _render_advanced(plan, audio_path, output_dir, duration, scene_index, narration)
    return _director.render_scene(narration, description, audio_path, output_dir, duration, chapter_num, total_chapters)


def render_quote(quote_text, output_dir, duration):
    if _ENABLE_ADVANCED:
        from visual_planner import plan_quote
        plan = plan_quote(quote_text, duration)
        plan.visual_theme = "japanese_room"
        plan.composition = "close_up"
        plan.color_palette = "japanese_style"
        plan.atmosphere = "indoor_warm"
        plan.camera_movement = "slow_push_in"
        plan.character_action = "thinking"
        plan.motion_effect = "fireflies"
        plan.vis_description = quote_text
        plan.text_content = ""
        return _render_advanced(plan, None, output_dir, duration, 999, quote_text)
    return _director.render_quote(quote_text, None, output_dir, duration)


def render_outro(closing_text, cta_text, audio_path, rms_values, output_dir, duration):
    if _ENABLE_ADVANCED:
        from visual_planner import plan_outro
        plan = plan_outro(closing_text, cta_text, duration)
        plan.visual_theme = "sunset"
        plan.composition = "wide_landscape"
        plan.color_palette = "sunset"
        plan.atmosphere = "golden_hour"
        plan.camera_movement = "crane_up"
        plan.character_action = "standing"
        plan.motion_effect = "particles"
        plan.vis_description = f"{closing_text} {cta_text}"
        plan.text_content = ""
        return _render_advanced(plan, audio_path, output_dir, duration, 1000, cta_text)
    return _director.render_outro(closing_text, cta_text, audio_path, output_dir, duration)


def _render_advanced(plan, audio_path, output_dir, duration, scene_index, narration):
    from renderers.advanced import AdvancedIllustrationRenderer
    r = AdvancedIllustrationRenderer()
    return r.render(plan, audio_path, output_dir, duration, scene_index=scene_index, narration=narration)


def reset_director():
    _director.reset()

