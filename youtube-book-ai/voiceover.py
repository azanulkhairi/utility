import hashlib
import re
import math
from pathlib import Path
from typing import List, Tuple

_TTS_ENGINE = None


def _get_tts(model_name=None):
    global _TTS_ENGINE
    if _TTS_ENGINE is None:
        from TTS.api import TTS
        if not model_name:
            model_name = "tts_models/en/ljspeech/vits"
        print(f"  Loading Coqui TTS: {model_name}")
        print("  (first run downloads model ~100MB, please wait...)")
        _TTS_ENGINE = TTS(model_name=model_name, progress_bar=True)
    return _TTS_ENGINE

MAX_SEGMENT_SECONDS = 15
AVG_WPM = 120

# ─── EXISTING FUNCTIONS (preserved) ────────────────────────────────────────────

def _format_for_speech(text):
    text = text.replace("...", ".").replace("..", ".")
    text = " ".join(text.split())
    return text


def _split_text_into_chunks(text, max_words):
    sentences = re.split(r'(?<=[.!?])\s+', text)
    chunks = []
    current = []
    current_count = 0

    for sentence in sentences:
        sentence = sentence.strip()
        if not sentence:
            continue
        word_count = len(sentence.split())

        if current_count + word_count <= max_words:
            current.append(sentence)
            current_count += word_count
        else:
            if current:
                chunks.append(" ".join(current))
            if word_count > max_words:
                words = sentence.split()
                for i in range(0, len(words), max_words):
                    chunks.append(" ".join(words[i:i + max_words]))
                current = []
                current_count = 0
            else:
                current = [sentence]
                current_count = word_count

    if current:
        chunks.append(" ".join(current))

    return chunks if chunks else [""]


def _estimate_words(seconds):
    return max(5, int((seconds / 60) * AVG_WPM))


def build_script(summary_data):
    parts = []
    parts.append(summary_data["hook"])
    parts.append(summary_data["intro"])

    for ch in summary_data["chapters"]:
        parts.append(f"{ch['title']}")
        ring_raw = ch.get("summary", ch.get("ringkasan", ch.get("narration", "")))
        contoh_raw = ch.get("example", ch.get("contoh", ""))
        ring_text = ring_raw["narration"] if isinstance(ring_raw, dict) else ring_raw
        contoh_text = contoh_raw["narration"] if isinstance(contoh_raw, dict) else contoh_raw
        parts.append(ring_text)
        parts.append(contoh_text)

    quote_raw = summary_data.get("quote", "")
    if isinstance(quote_raw, dict):
        quote_raw = quote_raw.get("text", quote_raw.get("narration", ""))
    parts.append(f"Quote from this book: {quote_raw}")

    closing_raw = summary_data.get("closing", "")
    if isinstance(closing_raw, dict):
        closing_raw = closing_raw.get("text", closing_raw.get("narration", ""))
    parts.append(closing_raw)

    cta_raw = summary_data.get("call_to_action", "")
    if isinstance(cta_raw, dict):
        cta_raw = cta_raw.get("text", cta_raw.get("narration", ""))
    parts.append(cta_raw)

    full = " ".join(parts)
    return _format_for_speech(full)


def estimate_duration(text, wpm=AVG_WPM):
    return (len(text.split()) / wpm) * 60


def split_into_segments(summary_data):
    segs = []

    def add(name, text):
        text = _format_for_speech(text)
        if not text.strip():
            return
        max_words = _estimate_words(MAX_SEGMENT_SECONDS)
        chunks = _split_text_into_chunks(text, max_words)
        for i, chunk in enumerate(chunks):
            if len(chunks) == 1:
                segs.append((name, chunk))
            else:
                segs.append((f"{name}_part{i+1:04d}", chunk))

    add("hook", summary_data["hook"])
    add("intro", summary_data["intro"])

    for ch in summary_data["chapters"]:
        add(f"chapter_{ch['number']}_title", f"{ch['title']}")

        ringkasan_raw = ch.get("summary", ch.get("ringkasan", ch.get("narration", "")))
        contoh_raw = ch.get("example", ch.get("contoh", ringkasan_raw))
        ringkasan_text = ringkasan_raw["narration"] if isinstance(ringkasan_raw, dict) else ringkasan_raw
        contoh_text = contoh_raw["narration"] if isinstance(contoh_raw, dict) else contoh_raw

        add(f"chapter_{ch['number']}_summary", ringkasan_text)
        add(f"chapter_{ch['number']}_example", contoh_text)

    add("quote", f"Quote from this book: {summary_data['quote']}")
    closing_raw = summary_data.get("closing", "")
    if isinstance(closing_raw, dict):
        closing_raw = closing_raw.get("text", closing_raw.get("narration", ""))
    add("closing", closing_raw)

    cta_raw = summary_data.get("call_to_action", "")
    if isinstance(cta_raw, dict):
        cta_raw = cta_raw.get("text", cta_raw.get("narration", ""))
    add("cta", cta_raw)

    return segs


# ─── TTS GENERATION (Coqui TTS + edge-tts fallback) ─────────────────────────

def _generate_one(text, output_path, retries=3):
    if not text.strip():
        print(f"  Skip TTS (empty): {output_path}")
        return

    # Coba Coqui TTS dulu
    for attempt in range(retries):
        try:
            tts = _get_tts()
            tts.tts_to_file(text=text, file_path=str(output_path))
            print(f"  OK: {output_path.name}")
            return
        except Exception as e:
            if attempt < retries - 1:
                print(f"  Retry {output_path.name}: {e}")
            else:
                # Fallback ke edge-tts (gratis, neural, sudah terinstall)
                try:
                    _generate_one_edge(text, output_path)
                    print(f"  OK (edge-tts): {output_path.name}")
                    return
                except Exception as e2:
                    print(f"  FAIL: {output_path.name}: {e2}")


def _generate_one_edge(text, output_path):
    """Fallback TTS gratis via edge-tts (Microsoft neural voice)."""
    import asyncio
    try:
        import edge_tts
    except ImportError:
        raise RuntimeError("edge-tts not installed")
    voice = "en-US-GuyNeural"  # suara pria, cocok faceless
    async def _run():
        comm = edge_tts.Communicate(text, voice)
        await comm.save(str(output_path))
    asyncio.new_event_loop().run_until_complete(_run())


def generate_all_tts(segments, lang="en", output_dir="output"):
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    audio_files = []

    for name, text in segments:
        if not text.strip():
            continue

        text_hash = hashlib.md5(text.encode()).hexdigest()[:8]
        filename = output_dir / f"audio_{name}_{text_hash}.wav"

        if filename.exists():
            audio_files.append((name, str(filename), text))
            continue

        _generate_one(text, filename)

        audio_files.append((name, str(filename), text))

    return audio_files


def generate_srt(segments, audio_files, output_path, lang="en"):
    """
    Buat file .srt yang sinkron dengan audio (berurutan: hook, intro,
    chapter_N_title, chapter_N_summary, chapter_N_example, quote, closing, cta).
    Setiap segment = 1 subtitle cue dengan timestamp berdasarkan durasi audio.
    """
    from moviepy import AudioFileClip

    def _fmt(sec):
        h = int(sec // 3600)
        m = int((sec % 3600) // 60)
        s = int(sec % 60)
        ms = int((sec - int(sec)) * 1000)
        return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

    cues = []
    t = 0.0
    # audio_files sudah berurutan sesuai urutan TTS
    for name, path, text in audio_files:
        try:
            dur = AudioFileClip(path).duration
        except Exception:
            dur = max(1.0, len(text.split()) / AVG_WPM * 60)
        text_clean = " ".join(text.split())
        if text_clean.strip():
            cues.append((_fmt(t), _fmt(t + dur), text_clean))
        t += dur

    lines = []
    for i, (start, end, txt) in enumerate(cues, 1):
        lines.append(str(i))
        lines.append(f"{start} --> {end}")
        lines.append(txt)
        lines.append("")

    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(lines), encoding="utf-8")
    return str(out)
