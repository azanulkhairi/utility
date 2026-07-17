"""
OpenStudio AI — TTS Generator v2.0 with SSML
Supports dynamic emphasis, prosody, and natural pauses.
"""

import asyncio, sys, json, subprocess, os, re
from pathlib import Path

SSML_TEMPLATE = """<?xml version="1.0" encoding="UTF-8"?>
<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="{lang}">
  <voice name="{voice}">
    {body}
  </voice>
</speak>
"""

LANG_VOICE_MAP = {
    'id': 'id-ID-ArdiNeural',
    'en': 'en-US-JennyNeural',
    'en-gb': 'en-GB-SoniaNeural',
    'ja': 'ja-JP-NanamiNeural',
    'ko': 'ko-KR-SunHiNeural',
    'zh': 'zh-CN-XiaoxiaoNeural',
    'es': 'es-ES-ElviraNeural',
    'fr': 'fr-FR-DeniseNeural',
    'de': 'de-DE-KatjaNeural',
    'ar': 'ar-SA-ZariyahNeural',
    'ru': 'ru-RU-SvetlanaNeural',
    'pt': 'pt-BR-FranciscaNeural',
}

EMPHASIS_WORDS = {
    'KEY', 'KRITIKAL', 'PENTING', 'VITAL', 'WAJIB', 'HARUS', 'SELALU',
    'TIDAK', 'JANGAN', 'BUKAN', 'AKAN', 'SUDAH', 'BISA', 'KITA',
    'MOST', 'BEST', 'WORST', 'NEVER', 'ALWAYS', 'EVERY', 'ALL', 'NONE',
    'SANGAT', 'BENAR-BENAR', 'SEGALA', 'SEMUA', 'CUMA', 'HANYA',
}

PAUSE_AFTER = {'.', '!', '?'}
SHORT_PAUSE_AFTER = {',', ';', ':'}

def build_ssml(sections, language='id'):
    """Convert script sections to SSML with emphasis and pacing.
    v3.0: Integrasi Ollama (qwen3:14b) untuk dynamic emphasis berbasis konteks.
    """
    voice = LANG_VOICE_MAP.get(language, 'id-ID-ArdiNeural')
    body_parts = []

    # Try to enrich emphasis with local LLM
    ollama_emphasis = {}
    try:
        from ollama_bridge import get_ollama
        client = get_ollama()
        if client.check_health():
            # Collect all section texts for batch enrichment
            all_texts = []
            for section in sections:
                content = section.get('content', '') or section.get('voice_text', '')
                if content.strip():
                    all_texts.append(content)
            # Enrich each section with LLM
            for text in all_texts:
                enriched = client.enrich_ssml(text, sections[all_texts.index(text)].get('emotion', '') if all_texts.index(text) < len(sections) else '')
                if enriched and len(enriched) > len(text) * 0.5:
                    ollama_emphasis[text[:50]] = enriched
    except Exception:
        pass

    for i, section in enumerate(sections):
        content = section.get('content', '') or section.get('voice_text', '')
        purpose = section.get('purpose', '')
        emotion = section.get('emotion', '')
        pace = section.get('pace', 'medium')

        if not content.strip():
            continue

        if i > 0:
            body_parts.append('\n    <break time="500ms"/>')

        # Opening emphasis for new sections
        if i == 0 or purpose in ('hook', 'insight', 'reveal'):
            body_parts.append('\n    <prosody rate="90%" pitch="+5%">')
        else:
            body_parts.append('\n    <prosody>')

        # Use Ollama-enriched text if available (falls back to rule-based)
        ollama_key = content[:50]
        if ollama_key in ollama_emphasis:
            ssml_text = ollama_emphasis[ollama_key]
        else:
            words = content.split()
            ssml_words = []
            for word in words:
                clean_word = word.strip('.,!?;:()""\'')
                if clean_word.upper() in EMPHASIS_WORDS:
                    ssml_words.append(f'<emphasis level="strong">{word}</emphasis>')
                elif len(clean_word) >= 10:
                    ssml_words.append(f'<prosody rate="85%">{word}</prosody>')
                else:
                    ssml_words.append(word)
            ssml_text = ' '.join(ssml_words)

        # Add natural pauses for punctuation
        ssml_text = ssml_text.replace('. ', '.<break time="400ms"/> ')
        ssml_text = ssml_text.replace('! ', '!<break time="500ms"/> ')
        ssml_text = ssml_text.replace('? ', '?<break time="500ms"/> ')
        ssml_text = ssml_text.replace(', ', ',<break time="150ms"/> ')
        ssml_text = ssml_text.replace('; ', ';<break time="200ms"/> ')

        body_parts.append(ssml_text)
        body_parts.append('</prosody>')

    body = ''.join(body_parts)
    return SSML_TEMPLATE.format(lang=language, voice=voice, body=body)


def build_ssml_fallback(full_text, language='id'):
    """Simple SSML for plain text (no sections)."""
    voice = LANG_VOICE_MAP.get(language, 'id-ID-ArdiNeural')
    text = full_text
    text = text.replace('. ', '.<break time="400ms"/> ')
    text = text.replace('! ', '!<break time="500ms"/> ')
    text = text.replace('? ', '?<break time="500ms"/> ')
    text = text.replace(', ', ',<break time="150ms"/> ')

    for word in EMPHASIS_WORDS:
        text = re.sub(
            rf'\b{re.escape(word)}\b',
            f'<emphasis level="strong">{word}</emphasis>',
            text, flags=re.IGNORECASE
        )

    body = f'<prosody rate="100%" pitch="0%">{text}</prosody>'
    return SSML_TEMPLATE.format(lang=language, voice=voice, body=body)


async def generate_tts(ssml, output_path, language='id'):
    """Generate TTS audio from SSML using edge-tts."""
    mp3_path = output_path.replace('.wav', '.mp3')
    voice = LANG_VOICE_MAP.get(language, 'id-ID-ArdiNeural')
    communicate = edge_tts.Communicate(ssml, voice)
    await communicate.save(mp3_path)

    subprocess.run([
        'ffmpeg', '-y', '-i', mp3_path,
        '-acodec', 'pcm_s16le', '-ar', '44100', '-ac', '1',
        '-af', 'loudnorm=I=-16:LRA=2:TP=-1.5',
        output_path
    ], capture_output=True, check=True)

    if os.path.exists(mp3_path):
        os.remove(mp3_path)

    duration = 0
    try:
        probe = subprocess.run([
            'ffprobe', '-v', 'quiet', '-print_format', 'json',
            '-show_format', output_path
        ], capture_output=True, text=True)
        info = json.loads(probe.stdout)
        duration = float(info.get('format', {}).get('duration', 0))
    except Exception:
        pass

    return duration


def main():
    script_path = sys.argv[1]
    output_path = sys.argv[2]
    language = sys.argv[3] if len(sys.argv) > 3 else 'id'

    data = json.loads(Path(script_path).read_text('utf-8'))

    # Prefer sections, then paragraphs, then fallback
    sections = data.get('sections', [])
    paragraphs = data.get('paragraphs', [])
    content = data.get('content', '')

    if sections:
        ssml = build_ssml(sections, language)
    elif paragraphs:
        ssml = build_ssml(paragraphs, language)
    elif content:
        ssml = build_ssml_fallback(content, language)
    else:
        ssml = build_ssml_fallback(json.dumps(data), language)

    # Try edge-tts first with timeout
    import asyncio, subprocess, os
    try:
        duration = asyncio.run(asyncio.wait_for(
            generate_tts(ssml, output_path, language),
            timeout=180
        ))
        print(f'TTS OK: {output_path} ({duration:.2f}s)')
        return
    except Exception as e:
        print(f'edge-tts failed: {e}, trying gTTS fallback...')

    # Fallback: gTTS (Google TTS)
    try:
        from gtts import gTTS
        combined_text = ' '.join(
            s.get('content', '') or s.get('voice_text', '')
            for s in (sections if sections else paragraphs)
        )
        if not combined_text:
            combined_text = content or 'Tidak ada teks tersedia.'
        tts = gTTS(text=combined_text, lang=language, slow=False)
        mp3_path = output_path.replace('.wav', '_gtts.mp3')
        tts.save(mp3_path)
        subprocess.run([
            'ffmpeg', '-y', '-i', mp3_path,
            '-acodec', 'pcm_s16le', '-ar', '44100', '-ac', '1',
            '-af', 'loudnorm=I=-16:LRA=2:TP=-1.5',
            output_path
        ], capture_output=True, check=True)
        if os.path.exists(mp3_path):
            os.remove(mp3_path)
        print(f'TTS OK (gTTS): {output_path}')
    except Exception as e2:
        print(f'gTTS also failed: {e2}')
        # Create silent fallback
        import struct
        sample_rate = 44100
        total_est = sum(
            s.get('estimated_duration', s.get('estimatedDuration', 5) or 5)
            for s in (sections if sections else paragraphs)
        ) or 180
        num_samples = int(sample_rate * total_est)
        with open(output_path, 'wb') as f:
            data_size = num_samples * 2
            f.write(struct.pack('<4sI4s', b'RIFF', 36 + data_size, b'WAVE'))
            f.write(struct.pack('<4sIHHIIHH', b'fmt ', 16, 1, 1, sample_rate, sample_rate * 2, 2, 16))
            f.write(struct.pack('<4sI', b'data', data_size))
            f.write(b'\x00\x00' * num_samples)
        print(f'Silent WAV fallback: {output_path}')


if __name__ == '__main__':
    main()
