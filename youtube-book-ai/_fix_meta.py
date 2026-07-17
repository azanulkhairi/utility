import sys, json
sys.argv = ["main.py"]
from pathlib import Path
import main
from summarizer import get_book_by_title
from metadata_generator import generate_metadata

book = {"title": "Atomic Habits", "author": "James Clear", "category": "self-improvement"}
out_dir = Path(main.load_config()["output_dir"]) / "Atomic Habits"

# Load cached summary
summary = json.loads((out_dir / "summary.json").read_text(encoding="utf-8"))
metadata = generate_metadata(book, summary, "en", mode="lessons")

meta_path = out_dir / "metadata.json"
mp = json.loads(meta_path.read_text(encoding="utf-8"))
mp["title"] = metadata["title"]
mp["description"] = metadata["description"]
mp["hashtags"] = " ".join(metadata["hashtags"])
mp["tags"] = ", ".join(metadata["tags"])
mp["thumbnail_text"] = metadata.get("thumbnail_text", "")
mp["category"] = metadata.get("category", "Education")
mp["fair_use_notice"] = "Original life-lessons commentary inspired by the book. Not a replacement for the original work."
meta_path.write_text(json.dumps(mp, indent=2, ensure_ascii=False), encoding="utf-8")
print("METADATA UPDATED:")
print("  title:", mp["title"])
print("  category:", mp["category"])
print("  hashtags:", mp["hashtags"])
