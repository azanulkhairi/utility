import sys
sys.path.insert(0, "D:/Project/youtube-book-ai")
import animator
from renderers.advanced import AdvancedIllustrationRenderer
from visual_planner import ScenePlan

animator.enable_advanced(True, True)

plan = ScenePlan(scene_type="illustration", subject="", location="", camera="medium",
                lighting="warm", mood="focused", duration=4.0, keywords=[], text_overlay=False, text_content="")
plan.vis_description = "A person writing daily goals in a notebook at a wooden desk, motivated and focused"
plan.visual_theme = "workspace"
plan.color_palette = "warm_orange"
plan.atmosphere = "indoor_warm"
plan.camera_movement = "slow_push_in"
plan.character_action = "writing"
plan.motion_effect = "none"

r = AdvancedIllustrationRenderer()
out = r.render(plan, None, "D:/Project/youtube-book-ai/_test_adv", 4.0, scene_index=0, narration=plan.vis_description)
print("RENDERED", out)
