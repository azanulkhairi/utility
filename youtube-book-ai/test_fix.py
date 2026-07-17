import sys, os
sys.path.insert(0, "D:\\Project\\youtube-book-ai")
os.chdir("D:\\Project\\youtube-book-ai")

from pathlib import Path
from renderers.chapter import ChapterRenderer
from visual_planner import ScenePlan

out = Path("preview_v2")
out.mkdir(exist_ok=True)

r = ChapterRenderer()

chapters = [
    ("Bab 1: Atomic Habits - Cara Membangun Kebiasaan Baik", "v2_atomic"),
    ("Bab 3: Cara Berpikir Orang Sukses", "v2_berpikir"),
    ("Bab 5: Menemukan Ikigai", "v2_ikigai"),
    ("Bab 2: The Power of Habit - Kekuatan Kebiasaan", "v2_power"),
    ("Bab 7: Growth Mindset - Pola Pikir Berkembang", "v2_growth"),
]

for text, fname in chapters:
    plan = ScenePlan(
        scene_type="chapter",
        subject=text.split(":")[1].strip() if ":" in text else text,
        text_content=text,
        duration=5.0,
    )
    path = r.render(plan, None, str(out), 5.0, scene_index=0)
    new = out / f"{fname}.mp4"
    os.replace(path, str(new))
    print(f"  {new.name} -> {os.path.getsize(new)/1024:.0f} KB")

# Verify
from moviepy import VideoFileClip
print("\nVerification:")
for f in sorted(Path(out).iterdir()):
    if f.suffix == ".mp4":
        v = VideoFileClip(str(f))
        print(f"  {f.name}: {v.w}x{v.h}, {v.duration:.1f}s, OK")
        v.close()

print(f"\nOutput: {out.resolve()}")
