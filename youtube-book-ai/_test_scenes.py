import sys
sys.path.insert(0, "D:/Project/youtube-book-ai")
import animator
from renderers.advanced import AdvancedIllustrationRenderer
from visual_planner import ScenePlan

animator.enable_advanced(True, True)

def make(scene_index, out_name):
    plan = ScenePlan(scene_type="illustration", subject="", location="", camera="medium",
                     lighting="warm", mood="focused", duration=3.0, keywords=[], text_overlay=False, text_content="")
    plan.vis_description = "A person writing daily goals in a notebook at a wooden desk, motivated and focused"
    plan.visual_theme = "workspace"; plan.color_palette = "warm_orange"
    plan.atmosphere = "indoor_warm"; plan.camera_movement = "slow_push_in"
    plan.character_action = "writing"; plan.motion_effect = "none"
    r = AdvancedIllustrationRenderer()
    out = r.render(plan, None, "D:/Project/youtube-book-ai/_test_adv2", 3.0, scene_index=scene_index, narration=plan.vis_description)
    print(out, "seed", scene_index)

make(101, "a"); make(202, "b")
