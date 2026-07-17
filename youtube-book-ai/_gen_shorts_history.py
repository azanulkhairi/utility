"""
_gen_shorts_history.py — Generate SHORTS vertikal (9:16) untuk SEMUA chapter
dari buku yang diproses.

Secara default memproses semua buku ber-history (field `filename` di books/library.json).
Bisa juga memaksa buku tertentu via --book (misal buku yg ada di output/ tapi
belum tercatat sebagai history).

Cara pakai:
    python _gen_shorts_history.py
    python _gen_shorts_history.py --lang en
    python _gen_shorts_history.py --book "Sapiens" --book "The Art of War"
"""
import sys
import json
import argparse
from pathlib import Path
from moviepy import AudioFileClip, concatenate_audioclips

sys.path.insert(0, str(Path(__file__).parent))

from config.settings import load_config
import shorts as shorts_module

BOOKS_DB_FILE = Path(__file__).parent / "books" / "library.json"


def _sp(t):
    try:
        print(t)
    except UnicodeEncodeError:
        print(t.encode("ascii", "replace").decode("ascii"))


def load_history_books():
    if not BOOKS_DB_FILE.exists():
        return []
    db = json.loads(BOOKS_DB_FILE.read_text(encoding="utf-8-sig"))
    return [b for b in db if b.get("filename")]


def process_book(book, output_root, total_made):
    safe_title = "".join(c for c in book["title"] if c.isalnum() or c in " _-")[:50].strip()
    output_dir = output_root / safe_title
    summary_cache = output_dir / "summary.json"
    if not summary_cache.exists():
        _sp(f"\n[SKIP] {book['title']}: summary.json tidak ditemukan di {output_dir}")
        return total_made

    summary = json.loads(summary_cache.read_text(encoding="utf-8"))
    chapters = summary.get("chapters", [])
    if not chapters:
        _sp(f"\n[SKIP] {book['title']}: tidak ada chapters di summary.")
        return total_made

    shorts_dir = output_dir / "shorts"
    shorts_dir.mkdir(parents=True, exist_ok=True)

    # Hapus hasil lama agar scene di-render ulang dari nol (tidak reuse)
    import shutil
    for old in shorts_dir.glob("short_*.mp4"):
        old.unlink()
    for old in shorts_dir.glob("_audio_lesson_*.wav"):
        old.unlink()
    tmp_short = shorts_dir / "_short_tmp"
    if tmp_short.exists():
        shutil.rmtree(tmp_short, ignore_errors=True)

    # Kumpulkan semua file audio (nama: audio_chapter_{N}_summary_partXXXX_hash.mp3)
    all_audio = sorted(output_dir.glob("audio_chapter_*.mp3")) + \
                sorted(output_dir.glob("audio_chapter_*.wav"))

    def _match(num, kind):
        return [str(p) for p in all_audio
                if p.name.startswith(f"audio_chapter_{num}_{kind}_")]

    _sp(f"\n=== {book['title']} ({len(chapters)} chapters) ===")
    made = 0
    for i, ch in enumerate(chapters):
        num = ch["number"]
        s_keys = _match(num, "summary") or _match(num, "ringkasan")
        e_keys = _match(num, "example") or _match(num, "contoh")
        if not s_keys:
            _sp(f"   [SKIP] Chapter {num}: audio tidak ditemukan")
            continue

        clips = [AudioFileClip(p) for p in (s_keys + e_keys)]
        comb = concatenate_audioclips(clips) if len(clips) > 1 else clips[0]
        if comb.duration > 60:
            comb = comb.subclipped(0, 60)
        elif comb.duration < 20:
            comb = comb.subclipped(0, min(comb.duration, 20))
        comb_path = str(shorts_dir / f"_audio_lesson_{i:02d}.wav")
        comb.write_audiofile(comb_path, fps=44100, logger=None)
        for c in clips:
            c.close()
        comb.close()

        sp = shorts_module.make_short(ch, comb_path, str(shorts_dir),
                                      scene_index=i, book_title=book["title"])
        _sp(f"   Short {i+1} (ch {num}): {sp}")
        made += 1

    _sp(f"   Shorts dibuat: {made}/{len(chapters)}")
    return total_made + made


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--lang", "-l", default="en")
    parser.add_argument("--book", "-b", action="append", default=[],
                        help="Paksa proses buku tertentu (bisa diulang)")
    args = parser.parse_args()

    config = load_config()
    output_root = Path(config["output_dir"])

    books = []
    if args.book:
        for title in args.book:
            books.append({"title": title, "author": "?"})
    else:
        books = load_history_books()

    if not books:
        _sp("Tidak ada buku untuk diproses.")
        return

    _sp(f"Memproses {len(books)} buku:")
    for b in books:
        _sp(f"  - {b['title']}")

    total_made = 0
    for book in books:
        total_made = process_book(book, output_root, total_made)

    _sp(f"\nSELESAI. Total shorts: {total_made}")


if __name__ == "__main__":
    main()
