"""
OpenStudio AI — SSML Preprocessor v1.0 (FREE)
Adds emphasis, pause, and prosody markers to script text before TTS.
edge-tts supports limited SSML, so we use text-based markers.

How it works:
  - Scans script for emphasis markers like [EMPHASIS], [BEAT], [PACE]
  - Converts to text formatting that edge-tts can interpret
  - Adds punctuation-based pauses for natural rhythm
  - Highlights keywords with ALL CAPS for emphasis
"""

import re
import json


def preprocess_script(script_text, language="id-ID"):
    """
    Preprocess script text for better TTS delivery.
    
    Transformations:
      [EMPHASIS]keyword[/EMPHASIS] → keyword in ALL CAPS
      [BEAT] → pause (comma + space)
      [PACE: fast] → no change (metadata)
      [PACE: slow] → no change (metadata)
      Ensures sentences end with proper punctuation
      Adds natural pauses (commas) at clause boundaries
    """
    if not script_text:
        return script_text

    text = script_text

    # 1. Handle [EMPHASIS] markers
    text = re.sub(
        r'\[EMPHASIS\](.*?)\[/EMPHASIS\]',
        lambda m: m.group(1).upper() + '!',
        text,
        flags=re.IGNORECASE
    )

    # 2. Handle [BEAT] markers → short pause (with space cleanup)
    text = re.sub(r'\s*\[BEAT\]\s*', '... ', text, flags=re.IGNORECASE)

    # 3. Handle [PACE: fast] → just strip marker
    text = re.sub(r'\[PACE:\s*fast\]', '', text, flags=re.IGNORECASE)
    text = re.sub(r'\[PACE:\s*slow\]', '', text, flags=re.IGNORECASE)

    # 4. Remove other annotation markers
    text = re.sub(r'\[VISUAL:[^\]]*\]', '', text)
    text = re.sub(r'\[VISUAL[^\]]*\]', '', text)

    # 5. Clean up: multiple spaces, commas at line start, etc.
    text = re.sub(r'\s+', ' ', text).strip()
    text = re.sub(r'^,\s*', '', text)
    text = re.sub(r',\s*,', ',', text)
    text = re.sub(r'\s+,', ',', text)
    text = re.sub(r',\.', '.', text)
    text = re.sub(r'\. ,', '. ', text)
    text = re.sub(r',\.', '.', text)

    # 6. Add emphasis to key words through context marking
    # (edge-tts doesn't support full SSML but responds to punctuation)
    
    # 7. Ensure sentences end with proper punctuation
    sentences = re.split(r'(?<=[.!?])\s+', text)
    processed = []
    for s in sentences:
        s = s.strip()
        if s and s[-1] not in '.!?':
            s += '.'
        processed.append(s)
    text = ' '.join(processed)

    return text


def preprocess_script_file(input_path, output_path=None):
    """Preprocess a script JSON file."""
    with open(input_path, 'r', encoding='utf-8') as f:
        data = json.load(f)

    if isinstance(data, dict):
        sections = data.get('sections', [])
        if sections:
            for section in sections:
                content = section.get('text', section.get('content', ''))
                section['originalText'] = content
                section['text'] = preprocess_script(content)
                section['content'] = section['text']
        else:
            for key in ('body', 'content', 'fullScript'):
                if key in data and isinstance(data[key], str):
                    data['originalText'] = data[key]
                    data[key] = preprocess_script(data[key])
    elif isinstance(data, str):
        data = preprocess_script(data)

    if output_path:
        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
        print(f"[SSML] Preprocessed: {input_path} -> {output_path}")
    return data


def extract_emphasis_words(text, max_words=10):
    """Extract words that should be emphasized (CAPS in preprocessed text)."""
    caps_words = re.findall(r'\b[A-Z]{3,}\b', text)
    # Filter out common acronyms
    skip = {'THE', 'AND', 'FOR', 'ARE', 'NOT', 'WAS', 'HAS', 'HAD', 'ALL', 'BUT', 'CAN', 'ITS'}
    return [w for w in caps_words if w not in skip][:max_words]


if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1:
        result = preprocess_script_file(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
        if isinstance(result, str):
            print(result[:500])
        else:
            print(json.dumps(result, indent=2, ensure_ascii=False)[:500])
    else:
        # Demo
        test = "Most people think [EMPHASIS]habits[/EMPHASIS] are about willpower. [BEAT] But the truth is different. [PACE: slow] This is the key insight."
        print("Original:", test)
        print("Processed:", preprocess_script(test))
