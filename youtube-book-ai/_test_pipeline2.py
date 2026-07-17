import animator
from image_generator import generate_from_plan, build_prompt
from visual_planner import ScenePlan

animator.enable_advanced(True, True)

# Replikasi exact apa yang dilakukan render_visualization
narration = "A person writing daily goals in a notebook at a wooden desk, motivated and focused, sunny morning light through a window, cozy home office, they feel the power of clarity and purpose. This is the core idea: you must know exactly what you want before the universe can help you get there."

plan = ScenePlan(scene_type="illustration", subject="", location="", camera="medium",
                lighting="warm", mood="focused", duration=5.0, keywords=[], text_overlay=False, text_content="")
plan.vis_description = narration
plan.visual_theme = "workspace"
plan.color_palette = "warm_orange"
plan.atmosphere = "indoor_warm"
plan.camera_movement = "slow_push_in"

# Cetak prompt seperti yang akan dikirim ke SDXL
from renderers.advanced import _CARTOON
print("CARTOON FLAG:", _CARTOON)
prompt = build_prompt(plan.vis_description, plan.visual_theme, plan.color_palette, plan.atmosphere, cartoon=_CARTOON)
print("PROMPT:", prompt)
print("EST TOKENS:", len(prompt)//4)

img = generate_from_plan(plan, seed=1, cartoon=_CARTOON)
img.save("D:/Project/youtube-book-ai/test_pipeline_img.png")
print("SAVED test_pipeline_img.png", img.size)
