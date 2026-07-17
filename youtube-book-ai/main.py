import sys
import json
import argparse
from pathlib import Path
from datetime import datetime
from config.settings import load_config
from summarizer import summarize_book, get_book_by_title, mark_book_done, list_available_books
from voiceover import build_script, split_into_segments, generate_all_tts, estimate_duration
from animator import render_intro, render_visualization, render_chapter, render_quote, render_outro, reset_director
from moviepy import AudioFileClip, VideoFileClip, concatenate_videoclips, concatenate_audioclips, CompositeAudioClip


def assemble_video(segments, output_path, bgm_path=None, subtitles=None):
    clips = []
    for name, video_path, audio_path in segments:
        if not Path(video_path).exists() or not Path(audio_path).exists():
            print(f"  Skip {name}: file not found")
            continue
        v = VideoFileClip(video_path)
        a = AudioFileClip(audio_path)
        dur = min(v.duration, a.duration)
        v = v.subclipped(0, dur).with_audio(a.subclipped(0, dur))
        clips.append(v)

    if not clips:
        raise ValueError("No segments to assemble")

    from moviepy.video.fx import CrossFadeIn, CrossFadeOut
    fade = 0.6
    for i, c in enumerate(clips):
        if len(clips) > 1:
            effects = []
            if i > 0:
                effects.append(CrossFadeIn(fade))
            if i < len(clips) - 1:
                effects.append(CrossFadeOut(fade))
            if effects:
                c = c.with_effects(effects)
            clips[i] = c

    final = concatenate_videoclips(clips, method="compose")

    if bgm_path and Path(bgm_path).exists():
        try:
            bgm = AudioFileClip(bgm_path)
            bgm = bgm.with_duration(final.duration)
            bgm = bgm.with_volume_scaled(0.10)
            original = final.audio
            if original:
                mixed = CompositeAudioClip([original, bgm])
                final = final.with_audio(mixed)
        except Exception as e:
            print(f"  BGM mix skip: {e}")

    out = Path(output_path)
    final.write_videofile(str(out), fps=30, codec="libx264", audio_codec="aac", threads=4, preset="ultrafast")
    final.close()
    for c in clips:
        c.close()
    return str(out)


def _clean_dir(d):
    d = Path(d)
    if d.exists():
        for f in d.rglob("*"):
            if f.is_file():
                f.unlink()
    d.mkdir(parents=True, exist_ok=True)


def generate_video(book_title=None, language="en", mode="book", make_shorts=False):
    config = load_config()
    output_root = Path(config["output_dir"])

    if book_title:
        book = get_book_by_title(book_title)
        if not book:
            print(f"Book '{book_title}' not found or already processed.")
            print("Available books:")
            for b in list_available_books():
                print(f"  - {b['title']} ({b['author']})")
            return None
    else:
        available = list_available_books()
        if not available:
            print("All books have been processed! Add new books in books/library.json")
            return None
        print("Available books:")
        for i, b in enumerate(available, 1):
            print(f"  {i}. {b['title']} - {b['author']}")
        print("\nUse: python main.py --book \"Book Title\"")
        return None

    safe_title = "".join(c for c in book["title"] if c.isalnum() or c in " _-")[:50].strip()
    output_dir = output_root / safe_title
    temp_dir = output_dir / "_temp"
    output_dir.mkdir(parents=True, exist_ok=True)
    temp_dir.mkdir(parents=True, exist_ok=True)
    # _clean_dir(temp_dir)  # resume mode: skip previous renders

    reset_director()

    print(f"\n{'='*50}")
    print(f"Book: {book['title']} - {book['author']}")
    print(f"Output: {output_dir}")
    print(f"{'='*50}")

    summary_cache = output_dir / "summary.json"
    if summary_cache.exists():
        print(f"1. Loading summary from cache ({summary_cache})...")
        summary = json.loads(summary_cache.read_text(encoding="utf-8"))
    else:
        if mode == "lessons":
            print("1. Generating LIFE LESSONS script via Ollama (original commentary)...")
            from life_lessons import summarize_as_life_lessons
            summary = summarize_as_life_lessons(book, language)
        else:
            print("1. Summarizing book via Ollama (per-chapter)...")
            summary = summarize_book(book, language)
        summary_cache.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"   {len(summary['chapters'])} chapters")

    print("2. Generating viral metadata...")
    try:
        from metadata_generator import generate_metadata
        metadata = generate_metadata(book, summary, language, mode=mode)
    except Exception:
        from metadata_generator import DISCLAIMER_TEXT, AFFILIATE_TEMPLATE
        chapters_str = "\n".join(f"{ch['emoji']} {ch['title']}" for ch in summary["chapters"])
        description = (
            f"LIFE LESSONS inspired by the ideas of {book['title']} by {book['author']}\n\n"
            f"{summary['hook']}\n\n{chapters_str}{DISCLAIMER_TEXT}{AFFILIATE_TEMPLATE}"
        )
        metadata = {
            "title": f"Life Lessons: {chapters_str.splitlines()[0].split(' ', 1)[-1] if chapters_str else book['title']}",
            "description": description,
            "hashtags": ["#lifelessons", "#selfimprovement", "#personalgrowth", "#mindset", "#productivity"],
            "tags": ["life lessons", "self improvement", "personal growth", "mindset", book["title"], book["author"]],
            "thumbnail_text": "Life Lessons",
            "category": "Education",
        }

    print("3. Generating voiceover (Coqui TTS, English)...")
    segments_data = split_into_segments(summary)
    audio_files = generate_all_tts(segments_data, lang=language, output_dir=str(output_dir))

    print("3b. Generating .srt subtitles (synced to audio)...")
    try:
        from voiceover import generate_srt
        srt_path = generate_srt(segments_data, audio_files, str(output_dir / "subtitles.srt"), lang=language)
        print(f"   SRT: {srt_path}")
    except Exception as e:
        print(f"   SRT skip: {e}")

    full_script = build_script(summary)
    est_dur = estimate_duration(full_script)
    print(f"   Estimated duration: {est_dur:.0f} seconds ({est_dur/60:.1f} minutes)")

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

    audio_map = {}
    for name, path, _text in audio_files:
        audio_map[name] = path

    segments = []

    print("4. Rendering video segments per-scene...")

    def find_all_audio(prefix):
        keys = [k for k in audio_map if k.startswith(prefix)]
        keys.sort()
        return [(k, audio_map[k]) for k in keys]

    def render_one(name, audio_path, is_title=False, ch=None, ch_num=None, total_chs=1, vis_desc="", nar=""):
        dur = AudioFileClip(audio_path).duration
        out = temp_dir / f"{name}"
        out.mkdir(parents=True, exist_ok=True)
        # Scene index unik per part agar tiap scene dapat gambar SDXL berbeda
        scene_index = (abs(hash(name)) % 100000) + 1
        if is_title and ch:
            v = render_chapter(ch, out, dur, total_chs)
        else:
            v = render_visualization(None, audio_path, None, out, dur, vis_desc, chapter_num=ch_num, total_chapters=total_chs, narration=nar, scene_index=scene_index)
        segments.append((name, v, audio_path))
        print(f"   {name} ({dur:.1f}s)")

    # INTRO
    hook_parts = find_all_audio("hook")
    intro_parts = find_all_audio("intro")
    all_intro = hook_parts + intro_parts
    if len(all_intro) >= 1:
        intro_dir = temp_dir / "intro"
        if len(all_intro) == 1:
            render_one("intro", all_intro[0][1])
        else:
            clips = [AudioFileClip(p) for _, p in all_intro]
            combined = concatenate_audioclips(clips)
            dur = combined.duration
            combined_path = temp_dir / "intro_audio.mp3"
            combined.write_audiofile(str(combined_path), fps=44100, bitrate="192k")
            combined.close()
            for c in clips:
                c.close()
            print(f"   Intro ({dur:.1f}s)...")
            v = render_intro(metadata["title"], book["author"], combined_path, None, intro_dir, dur)
            segments.append(("intro", v, str(combined_path)))

    # CHAPTERS
    for ch in summary["chapters"]:
        cn = ch["number"]
        ringkasan = ch.get("ringkasan", ch.get("summary", {"narration": "", "vis_description": ""}))
        contoh = ch.get("contoh", ch.get("example", {"narration": "", "vis_description": ""}))
        total_chs = len(summary["chapters"])

        title_parts = find_all_audio(f"chapter_{cn}_title")
        ringkasan_parts = find_all_audio(f"chapter_{cn}_summary") or find_all_audio(f"chapter_{cn}_ringkasan")
        contoh_parts = find_all_audio(f"chapter_{cn}_example") or find_all_audio(f"chapter_{cn}_contoh")

        if not title_parts:
            print(f"   Chapter {cn}: title audio not found, skip")
            continue

        print(f"   Lesson {cn}: '{ch['title']}'")
        for name, audio_path in title_parts:
            render_one(name, audio_path, is_title=True, ch=ch, total_chs=total_chs)

        for name, audio_path in ringkasan_parts:
            render_one(name, audio_path, ch_num=cn, total_chs=total_chs,
                       vis_desc=ringkasan.get("vis_description", ""),
                       nar=ringkasan.get("narration", ""))

        for name, audio_path in contoh_parts:
            render_one(name, audio_path, ch_num=cn, total_chs=total_chs,
                       vis_desc=contoh.get("vis_description", ""),
                       nar=contoh.get("narration", ""))

    # QUOTE
    quote_parts = find_all_audio("quote")
    if quote_parts:
        for name, audio_path in quote_parts:
            dur = AudioFileClip(audio_path).duration
            out = temp_dir / name
            out.mkdir(parents=True, exist_ok=True)
            v = render_quote(summary["quote"], out, dur)
            segments.append((name, v, audio_path))
            print(f"   {name} ({dur:.1f}s)")

    # OUTRO
    closing_parts = find_all_audio("closing")
    cta_parts = find_all_audio("cta")
    all_outro = closing_parts + cta_parts
    if len(all_outro) >= 1:
        outro_dir = temp_dir / "outro"
        if len(all_outro) == 1:
            render_one("outro", all_outro[0][1])
        else:
            clips = [AudioFileClip(p) for _, p in all_outro]
            combined = concatenate_audioclips(clips) if len(clips) > 1 else clips[0]
            dur = combined.duration
            combined_path = temp_dir / "outro_audio.mp3"
            combined.write_audiofile(str(combined_path), fps=44100)
            combined.close()
            for c in clips:
                c.close()
            print(f"   Outro ({dur:.1f}s)...")
            v = render_outro(summary["closing"], summary["call_to_action"], combined_path, None, outro_dir, dur)
            segments.append(("outro", v, str(combined_path)))

    final_video = output_dir / f"{timestamp}.mp4"
    print("5. Generating background music...")
    bgm_path = None
    try:
        AFC = AudioFileClip
        total_audio = 0
        for _name, _path, _text in audio_files:
            try:
                total_audio += AFC(_path).duration
            except Exception:
                pass
        bgm_dur = max(total_audio + 60, est_dur + 60)
        import bgm as bgm_module
        bgm_path = output_dir / f"bgm.wav"
        bgm_module.generate_bgm(bgm_dur, str(bgm_path))
        print(f"   BGM: {bgm_path} ({bgm_dur:.0f}s)")
    except Exception as e:
        print(f"   BGM skip: {e}")

    print("6. Assembling all video + audio segments...")
    assemble_video(segments, final_video,
                   bgm_path=str(bgm_path) if bgm_path else None)

    mark_book_done(book, summary.get("hook", ""), final_video.name)

    meta_payload = {
        "title": metadata["title"],
        "description": metadata["description"],
        "hashtags": " ".join(metadata["hashtags"]),
        "tags": ", ".join(metadata["tags"]),
        "thumbnail_text": metadata.get("thumbnail_text", ""),
        "category": metadata.get("category", "Education"),
        "video_file": final_video.name,
        "duration_sec": est_dur,
        "book": book["title"],
        "author": book["author"],
        "fair_use_notice": "Original life-lesson commentary inspired by the book's themes. Not a book review or a replacement for the original work.",
    }
    meta_path = output_dir / f"metadata.json"
    meta_path.write_text(json.dumps(meta_payload, indent=2, ensure_ascii=False), encoding="utf-8")

    shutil = __import__("shutil")
    shutil.rmtree(temp_dir, ignore_errors=True)

    def _sp(t):
        try:
            print(t)
        except UnicodeEncodeError:
            print(t.encode('ascii', 'replace').decode('ascii'))

    sep = "=" * 50
    _sp(f"\n{sep}")
    _sp("VIDEO COMPLETE!")
    _sp(sep)
    _sp(f"File: {final_video}")
    _sp(f"Size: {final_video.stat().st_size / 1024 / 1024:.1f} MB")
    _sp(f"Duration: ~{est_dur:.0f} seconds")
    _sp(f"Title: {metadata['title']}")
    _sp("Description:")
    _sp(metadata['description'][:300] + "...")
    _sp(f"Tags: {', '.join(metadata['tags'])}")
    _sp(f"Metadata saved to: {meta_path}")
    _sp(sep)

    # ── SHORTS (vertikal 1080x1920) untuk monetisasi cepat ──────────────────
    if make_shorts:
        try:
            import shorts as shorts_module
            shorts_dir = output_dir / "shorts"
            shorts_dir.mkdir(parents=True, exist_ok=True)
            print("\n7. Generating SHORTS (vertical) for each lesson/chapter...")
            made = 0
            for i, ch in enumerate(summary["chapters"][:5]):
                num = ch["number"]
                # Gabung audio summary + example agar durasi 20-60s
                s_keys = [k for k in audio_map if k.startswith(f"chapter_{num}_summary")]
                e_keys = [k for k in audio_map if k.startswith(f"chapter_{num}_example")]
                if not s_keys:
                    s_keys = [k for k in audio_map if k.startswith(f"chapter_{num}_ringkasan")]
                    e_keys = [k for k in audio_map if k.startswith(f"chapter_{num}_contoh")]
                if not s_keys:
                    continue
                clips = [AudioFileClip(audio_map[k]) for k in (s_keys + e_keys) if k in audio_map]
                comb = concatenate_audioclips(clips)
                if comb.duration > 60:
                    comb = comb.subclipped(0, 60)
                elif comb.duration < 20:
                    comb = comb.subclipped(0, min(comb.duration, 20))
                comb_path = str(shorts_dir / f"_audio_lesson_{i:02d}.wav")
                comb.write_audiofile(comb_path, fps=44100, logger=None)
                for c in clips:
                    c.close()
                comb.close()
                sp = shorts_module.make_short(ch, comb_path, str(shorts_dir), scene_index=i,
                                              book_title=book["title"])
                _sp(f"   Short {i+1}: {sp}")
                made += 1
            _sp(f"Shorts generated: {made}")
        except Exception as e:
            _sp(f"Shorts skip: {e}")

    return str(final_video)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="YouTube Book AI - Generate animated book summary videos")
    parser.add_argument("--book", "-b", type=str, help="Judul buku yang akan dirender")
    parser.add_argument("--lang", "-l", type=str, default="en", help="Language (default: en)")
    parser.add_argument("--advanced", "-a", action="store_true",
                        help="Pakai renderer advanced (parallax + kinetic typography + animated props)")
    parser.add_argument("--sdxl", "-s", action="store_true",
                        help="Generate latar dengan SDXL lokal (gratis, butuh GPU + model ~5GB)")
    parser.add_argument("--lessons", action="store_true",
                        help="Pivot ke mode LIFE LESSONS (original commentary, lebih aman monetisasi)")
    parser.add_argument("--shorts", action="store_true",
                        help="Juga buat video SHORT vertikal per lesson/chapter (untuk subscriber cepat)")
    args = parser.parse_args()

    import animator
    advanced = args.advanced or args.sdxl
    if advanced:
        animator.enable_advanced(enabled=True, sdxl_background=args.sdxl)
        print(">> ADVANCED MODE ON" + (" (SDXL background)" if args.sdxl else " (procedural background)"))

    mode = "lessons" if args.lessons else "book"
    generate_video(args.book, args.lang, mode=mode, make_shorts=args.shorts)
