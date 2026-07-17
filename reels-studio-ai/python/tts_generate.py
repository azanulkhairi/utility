"""
OpenStudio AI - TTS Generator v2.0 with SSML
Supports dynamic emphasis, prosody, and natural pauses.
"""

import asyncio, sys, json, subprocess, os, re
from pathlib import Path

try:
    import edge_tts
except Exception:  # pragma: no cover - optional dependency
    edge_tts = None

SSML_TEMPLATE = """<?xml version="1.0" encoding="UTF-8"?>
<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="{lang}">
  {body}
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

SKIP_CAPS = {
    'YANG', 'DENGAN', 'UNTUK', 'DALAM', 'PADA', 'DARI', 'ADALAH',
    'INI', 'ITU', 'THE', 'AND', 'FOR', 'ARE', 'NOT', 'WAS', 'HAS',
}

EMOTION_PROSODY = {
    'neutral':      {'rate': 1.00, 'pitch': '0%'},
    'curiosity':    {'rate': 1.00, 'pitch': '+3%'},
    'wonder':       {'rate': 0.96, 'pitch': '+4%'},
    'awe':          {'rate': 0.93, 'pitch': '+5%'},
    'anticipation': {'rate': 1.02, 'pitch': '+3%'},
    'urgency':      {'rate': 1.10, 'pitch': '+6%'},
    'excitement':   {'rate': 1.08, 'pitch': '+7%'},
    'inspiration':  {'rate': 1.00, 'pitch': '+4%'},
    'aspiration':   {'rate': 0.98, 'pitch': '+3%'},
    'hope':         {'rate': 0.97, 'pitch': '+3%'},
    'calm':         {'rate': 0.90, 'pitch': '-3%'},
    'reverence':    {'rate': 0.88, 'pitch': '-2%'},
    'satisfaction': {'rate': 0.95, 'pitch': '+1%'},
    'focus':        {'rate': 0.98, 'pitch': '0%'},
    'mystery':      {'rate': 0.93, 'pitch': '-1%'},
    'fear':         {'rate': 0.95, 'pitch': '-4%'},
    'joy':          {'rate': 1.06, 'pitch': '+6%'},
    'anger':        {'rate': 1.08, 'pitch': '+5%'},
    'sadness':      {'rate': 0.88, 'pitch': '-5%'},
    'tension':      {'rate': 1.05, 'pitch': '+2%'},
    'energetic':    {'rate': 1.10, 'pitch': '+6%'},
}


def _resolve_prosody(emotion, pace='medium'):
    """Return (rate_float, pitch_str) for an emotion/pace combo."""
    base = EMOTION_PROSODY.get((emotion or '').lower(), EMOTION_PROSODY['neutral'])
    rate = float(base['rate'])
    if pace == 'fast':
        rate *= 1.10
    elif pace == 'slow':
        rate *= 0.85
    rate = max(0.70, min(1.30, rate))
    return rate, base['pitch']


def _gap_for(purpose):
    """Natural pause length between sections (must include the 'ms' unit so
    edge-tts does not interpret a bare number as seconds - which produced
    multi-minute pauses and wildly inflated audio durations)."""
    return {
        'hook': '600ms',
        'insight': '550ms',
        'reveal': '550ms',
        'conclude': '600ms',
    }.get(purpose, '450ms')


def _wrap_emphasis(text):
    """Wrap intentional ALL-CAPS emphasis words in <emphasis> tags."""
    def _rep(m):
        w = m.group(1)
        return w if w in SKIP_CAPS else f'<emphasis level="strong">{w}</emphasis>'
    return re.sub(r'\b([A-Z]{4,})\b', _rep, text)


def _add_punctuation_breaks(text):
    """Insert natural pauses at punctuation without over-pausing."""
    text = text.replace('. ', '.<break time="420ms"/> ')
    text = text.replace('! ', '!<break time="480ms"/> ')
    text = text.replace('? ', '?<break time="480ms"/> ')
    text = text.replace(', ', ',<break time="180ms"/> ')
    text = text.replace('; ', ';<break time="220ms"/> ')
    return text


def _sanitize_llm_text(text):
    """Clean LLM-enriched SSML: drop stray braces/backticks and collapse
    accidental nested emphasis tags so edge-tts does not choke."""
    text = re.sub(r'[{}`]', '', text)
    # Drop any <speak> wrappers the LLM may have added (invalid when nested).
    text = text.replace('<speak>', '').replace('</speak>', '')
    # collapse <emphasis ...>...</emphasis>...</emphasis>...</emphasis>
    text = re.sub(
        r'<emphasis[^>]*>\s*<emphasis[^>]*>(.*?)</emphasis>\s*</emphasis>',
        r'<emphasis level="strong">\1</emphasis>',
        text,
        flags=re.IGNORECASE | re.DOTALL,
    )
    return text


def _limit_emphasis(text, max_per_sentence=1):
    """LLMs tend to emphasize far too many words, which sounds robotic.

    Keep at most max_per_sentence emphasis tags per sentence (the first
    ones), and unwrap the rest so only the genuinely important word is
    stressed - the key to natural-sounding delivery.
    """
    emphasis_re = re.compile(r'<emphasis[^>]*>(.*?)</emphasis>', re.IGNORECASE | re.DOTALL)
    result = []
    last = 0
    per_sent = 0
    for m in emphasis_re.finditer(text):
        between = text[last:m.start()]
        top_level = re.sub(r'<[^>]+>', '', between)
        n_terms = len(re.findall(r'[.!?]', top_level))
        if n_terms > 0:
            per_sent = 0
        result.append(between)
        if per_sent < max_per_sentence and m.group(1).strip():
            per_sent += 1
            result.append(m.group(0))
        else:
            result.append(m.group(1))
        last = m.end()
    result.append(text[last:])
    return ''.join(result)


def _naturalize_sentences(text, base_rate, base_pitch):
    """Split into sentences and give each a subtle prosodic contour so the
    delivery rises and falls naturally instead of sitting flat."""
    text = _wrap_emphasis(text)
    sentences = re.split(r'(?<=[.!?])\s+', text)
    out = []
    for s in sentences:
        s = s.strip()
        if not s:
            continue
        if s.endswith('?'):
            rate = base_rate * 1.02
            pitch = _shift_pitch(base_pitch, '+2%')
            gap = '450ms'
        elif s.endswith('!'):
            rate = base_rate * 1.06
            pitch = _shift_pitch(base_pitch, '+3%')
            gap = '500ms'
        else:
            rate = base_rate
            pitch = base_pitch
            gap = '420ms'
        s = s.replace(', ', ',<break time="180ms"/> ').replace('; ', ';<break time="220ms"/> ')
        out.append(
            f'<prosody rate="{rate*100:.0f}%" pitch="{pitch}">{s}</prosody>'
            f'<break time="{gap}"/>'
        )
    return ' '.join(out)


def _shift_pitch(base_pitch, delta):
    """Add a small percentage delta to a '+N%'/'-N%'/'0%' pitch string."""
    cur = 0
    if base_pitch and base_pitch not in ('0%', '0'):
        cur = float(base_pitch.replace('%', ''))
    add = float(delta.replace('%', ''))
    total = cur + add
    if abs(total) < 1:
        return '0%'
    return f"{total:+.0f}%"


def _enrich_with_ollama(sections):
    """Best-effort LLM enrichment: returns {id(section): enriched_text}."""
    result = {}
    try:
        from ollama_bridge import get_ollama
        client = get_ollama()
        if not client.check_health():
            return result
        for section in sections:
            content = (section.get('content', '')
                       or section.get('voice_text', '')
                       or section.get('text', ''))
            if not content.strip():
                continue
            enriched = client.enrich_ssml(content, section.get('emotion', ''))
            if enriched and len(enriched) > len(content) * 0.5:
                result[id(section)] = enriched
    except Exception:
        pass
    return result


def _strip_stage_tags(text):
    """Remove script-stage markup that must never be spoken by the TTS engine.

    Strips tokens like [EMPHASIS], [TYPOGRAPHY: ...], [PACE: fast], [BEAT],
    [VISUAL: ...], and any other [BRACKETED] directive so the voiceover reads
    clean natural language instead of reading the tags aloud.
    """
    if not text:
        return text
    text = re.sub(r'\[[^\]]*\]', '', text)
    text = re.sub(r'\s{2,}', ' ', text).strip()
    return text


def _strip_ssml(text):
    """Remove SSML/XML markup so plain-text TTS engines (gTTS) never read tags
    such as <emphasis>, <prosody>, <break>, <speak>, <?xml ...?> aloud.

    edge-tts parses SSML natively, but gTTS does not - passing it raw SSML
    makes it literally speak "xml version" and "emphasis". Stripping every tag
    first keeps the fallback readable.
    """
    if not text:
        return text
    # Drop processing instruction / declaration: <?xml ...?>
    text = re.sub(r'<\?[^>]*\?>', '', text)
    # Drop opening/closing/self-closing tags and their attributes.
    text = re.sub(r'</?[A-Za-z][^>]*>', '', text)
    # Any leftover emphasis/break fragments or attribute-like text.
    text = re.sub(r'\b(xml version|encoding|emphasis|prosody|break time)\b', '', text, flags=re.IGNORECASE)
    text = re.sub(r'\s{2,}', ' ', text).strip()
    return text


def build_ssml(sections, language='id'):
    """Convert script sections to natural SSML with emotion-aware prosody."""
    voice = LANG_VOICE_MAP.get(language, 'id-ID-ArdiNeural')
    body_parts = []

    ollama_map = _enrich_with_ollama(sections)

    for i, section in enumerate(sections):
        content = (section.get('content', '')
                   or section.get('voice_text', '')
                   or section.get('text', ''))
        content = _strip_stage_tags(content)
        if not content.strip():
            continue

        emotion = section.get('emotion', '') or 'neutral'
        pace = section.get('pace', 'medium')
        purpose = section.get('purpose', '')
        base_rate, base_pitch = _resolve_prosody(emotion, pace)

        if i == 0 or purpose in ('hook', 'insight', 'reveal'):
            base_rate *= 0.96

        if i > 0:
            body_parts.append(f'\n    <break time="{_gap_for(purpose)}"/>')

        if id(section) in ollama_map:
            cleaned = _sanitize_llm_text(ollama_map[id(section)])
            ssml_text = _limit_emphasis(_add_punctuation_breaks(cleaned), max_per_sentence=1)
        else:
            ssml_text = _naturalize_sentences(content, base_rate, base_pitch)

        body_parts.append('\n    ' + ssml_text)

    body = ''.join(body_parts)
    body = body.replace('<speak>', '').replace('</speak>', '')
    # Collapse consecutive <break> tags so we never stack two pauses back to
    # back (e.g. a section gap followed by an end-of-sentence break).
    body = re.sub(r'(<break[^>]*/>)\s*<break[^>]*/>', r'\1', body)
    return SSML_TEMPLATE.format(lang=language, body=body)


def build_ssml_fallback(full_text, language='id'):
    """Natural SSML for plain text (no sections)."""
    voice = LANG_VOICE_MAP.get(language, 'id-ID-ArdiNeural')
    text = _naturalize_sentences(_strip_stage_tags(full_text), 1.0, '0%')
    body = text
    return SSML_TEMPLATE.format(lang=language, body=body)


def _write_sentence_srt(output_path, boundaries):
    """Write voiceover.srt from collected sentence-boundary events.

    Each boundary carries the end offset (100 ns ticks) and the full sentence
    text, so every subtitle entry is a complete sentence - never truncated.
    """
    if not boundaries:
        return
    srt_path = output_path.replace('.wav', '.srt')
    lines = []
    prev = 0.0
    for i, (offset, text) in enumerate(boundaries, 1):
        end = offset / 10_000_000.0
        start = prev
        prev = end
        text = (text or '').strip()
        if not text:
            continue
        sh, sm, ss = int(start // 3600), int((start % 3600) // 60), int(start % 60)
        eh, em, es = int(end // 3600), int((end % 3600) // 60), int(end % 60)
        sms = int((start - int(start)) * 1000)
        ems = int((end - int(end)) * 1000)
        lines.append(str(i))
        lines.append(f'{sh:02d}:{sm:02d}:{ss:02d},{sms:03d} --> {eh:02d}:{em:02d}:{es:02d},{ems:03d}')
        lines.append(text)
        lines.append('')
    if lines:
        Path(srt_path).write_text('\n'.join(lines), 'utf-8')


async def generate_tts(ssml, output_path, language='id', voice=None):
    """Generate TTS audio using edge-tts.

    IMPORTANT: this build of edge-tts does NOT parse SSML reliably. When given
    a <speak> document it misreads the markup (speaking "xml version",
    "emphasis", etc. aloud) and wildly inflates durations. The robust fix is
    to strip ALL SSML/XML markup and feed edge-tts clean plain text, which it
    renders naturally and at the correct speed. We keep the SSML builder for
    callers that want the structured document, but the actual synthesis path
    uses plain text.
    """
    if voice is None:
        voice = LANG_VOICE_MAP.get(language, LANG_VOICE_MAP['id'])
    mp3_path = output_path.replace('.wav', '.mp3')

    plain_text = _strip_ssml(ssml).strip()

    try:
        if os.path.exists(output_path):
            os.remove(output_path)
    except Exception:
        pass
    duration = 0.0
    try:
        communicate = edge_tts.Communicate(plain_text, voice)
        await communicate.save(mp3_path)
        subprocess.run([
            'ffmpeg', '-y', '-i', mp3_path,
            '-acodec', 'pcm_s16le', '-ar', '44100', '-ac', '1',
            '-af', 'loudnorm=I=-16:LRA=2:TP=-1.5',
            output_path
        ], capture_output=True, check=True)
        if os.path.exists(mp3_path):
            os.remove(mp3_path)
        try:
            probe = subprocess.run([
                'ffprobe', '-v', 'quiet', '-print_format', 'json',
                '-show_format', output_path
            ], capture_output=True, text=True)
            duration = float(json.loads(probe.stdout).get('format', {}).get('duration', 0) or 0)
        except Exception:
            pass
    except Exception as e:
        print(f'[TTS] save() path failed ({e}); trying streaming fallback', flush=True)
        try:
            proc = subprocess.Popen([
                'ffmpeg', '-y', '-i', '-',
                '-acodec', 'pcm_s16le', '-ar', '44100', '-ac', '1',
                '-af', 'loudnorm=I=-16:LRA=2:TP=-1.5',
                output_path
            ], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            communicate = edge_tts.Communicate(plain_text, voice)
            boundaries = []

            def _ev(event, key, default=None):
                if isinstance(event, dict):
                    return event.get(key, default)
                return getattr(event, key, default)

            async for event in communicate.stream():
                etype = _ev(event, 'type')
                if etype == 'audio':
                    if proc.stdin:
                        proc.stdin.write(_ev(event, 'data', b''))
                elif etype == 'sentence_boundary':
                    offset = _ev(event, 'offset', None)
                    text = _ev(event, 'text', None)
                    if offset is not None:
                        boundaries.append((offset, text))
            if proc.stdin:
                try:
                    proc.stdin.close()
                except Exception:
                    pass
            proc.wait()
            if os.path.exists(mp3_path):
                os.remove(mp3_path)
            if not os.path.exists(output_path):
                raise RuntimeError('ffmpeg produced no WAV from stream')
            _write_sentence_srt(output_path, boundaries)
            try:
                probe = subprocess.run([
                    'ffprobe', '-v', 'quiet', '-print_format', 'json',
                    '-show_format', output_path
                ], capture_output=True, text=True)
                duration = float(json.loads(probe.stdout).get('format', {}).get('duration', 0) or 0)
            except Exception:
                pass
        except Exception as e2:
            print(f'[TTS] streaming fallback also failed: {e2}', flush=True)
            raise
    return duration


def main():
    script_path = sys.argv[1]
    output_path = sys.argv[2]
    language = sys.argv[3] if len(sys.argv) > 3 else 'id'

    data = json.loads(Path(script_path).read_text('utf-8'))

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

    import asyncio, subprocess, os
    try:
        if edge_tts is None:
            raise RuntimeError('edge_tts not installed')
        voice = LANG_VOICE_MAP.get(language, LANG_VOICE_MAP['id'])
        duration = asyncio.run(asyncio.wait_for(
            generate_tts(ssml, output_path, language, voice),
            timeout=180
        ))
        print(f'TTS OK: {output_path} ({duration:.2f}s)')
        return
    except Exception as e:
        print(f'edge-tts failed: {e}, trying gTTS fallback...')

    try:
        from gtts import gTTS
        combined_text = ' '.join(
            s.get('content', '') or s.get('voice_text', '')
            for s in (sections if sections else paragraphs)
        )
        if not combined_text:
            combined_text = content or 'Tidak ada teks tersedia.'
        # gTTS is plain-text only and does not understand SSML or stage tags.
        # Strip both so it never reads "xml version" / "emphasis" aloud.
        combined_text = _strip_ssml(_strip_stage_tags(combined_text))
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
