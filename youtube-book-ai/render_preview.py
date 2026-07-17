import sys, os
sys.path.insert(0, "D:\\Project\\youtube-book-ai")
os.chdir("D:\\Project\\youtube-book-ai")

from pathlib import Path
from renderers.chapter import ChapterRenderer
from visual_planner import ScenePlan

out = Path("preview_chapters")
out.mkdir(exist_ok=True)

r = ChapterRenderer()

chapters = [
    ("Bab 1: Atomic Habits - Cara Membangun Kebiasaan Baik", "01_atomic_habits"),
    ("Bab 3: Cara Berpikir Orang Sukses", "02_berpikir_sukses"),
    ("Bab 5: Menemukan Ikigai", "03_ikigai"),
]

for text, fname in chapters:
    plan = ScenePlan(
        scene_type="chapter",
        subject=text.split(":")[1].strip() if ":" in text else text,
        text_content=text,
        duration=5.0,
    )
    path = r.render(plan, None, str(out), 5.0, scene_index=0)
    # rename
    new = out / f"{fname}.mp4"
    os.replace(path, str(new))
    print(f"  {new.name} -> {os.path.getsize(new)/1024:.0f} KB")

print(f"\nSemua file di: {out.resolve()}")
