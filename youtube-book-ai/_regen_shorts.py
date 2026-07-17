import sys, json, re
sys.argv = ['main.py']
from pathlib import Path
import animator
animator.enable_advanced(enabled=True, sdxl_background=False)
import shorts as shorts_module
from summarizer import get_book_by_title
from life_lessons import summarize_as_life_lessons
from voiceover import split_into_segments, generate_all_tts
from moviepy import AudioFileClip, concatenate_audioclips

out_dir = Path('output/Atomic Habits')
book = get_book_by_title('Atomic Habits') or {'title': 'Atomic Habits', 'author': 'James Clear', 'category': 'self-improvement'}

# Regen summary lessons (dapat field 'point')
print('Generating life-lessons summary (with point)...')
summary = summarize_as_life_lessons(book, 'en')
out_dir.mkdir(parents=True, exist_ok=True)
(out_dir / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
print('chapters:', len(summary['chapters']))
for ch in summary['chapters']:
    print(' -', ch['title'], '| POINT:', ch.get('point', '')[:60])

# Generate audio untuk summary + example tiap chapter
segs = split_into_segments(summary)
audio_files = generate_all_tts(segs, lang='en', output_dir=str(out_dir))
audio_map = {name: path for name, path, _ in audio_files}

# Gabungkan audio summary+example per lesson -> 20-60s
import glob, os
made = 0
for i, ch in enumerate(summary['chapters'][:5]):
    num = ch['number']
    s_keys = [k for k in audio_map if k.startswith('chapter_%s_summary' % num)]
    e_keys = [k for k in audio_map if k.startswith('chapter_%s_example' % num)]
    if not s_keys:
        print('skip ch', num, 'no audio')
        continue
    clips = [AudioFileClip(audio_map[k]) for k in (s_keys + e_keys) if k in audio_map]
    comb = concatenate_audioclips(clips)
    dur = comb.duration
    # batasi 20-60s
    if dur > 60:
        comb = comb.subclipped(0, 60)
    elif dur < 20:
        comb = comb.subclipped(0, min(dur, 20))
    comb_path = str(out_dir / 'shorts' / f'_audio_lesson_{i:02d}.wav')
    Path(comb_path).parent.mkdir(parents=True, exist_ok=True)
    comb.write_audiofile(comb_path, fps=44100, logger=None)
    for c in clips:
        c.close()
    comb.close()

    sp = shorts_module.make_short(ch, comb_path, str(out_dir / 'shorts'), scene_index=i, book_title='Atomic Habits')
    print('Short', i + 1, '->', sp, '| dur', round(dur, 1), 's')
    made += 1
print('Shorts generated:', made)
