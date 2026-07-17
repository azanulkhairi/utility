import sys, json, re
sys.argv = ['main.py']
from pathlib import Path
import animator
animator.enable_advanced(enabled=True, sdxl_background=False)
import shorts as shorts_module
from voiceover import split_into_segments, generate_all_tts

out_dir = Path('output/Atomic Habits')
summary = json.loads((out_dir / 'summary.json').read_text(encoding='utf-8'))

# Generate audio (cached by hash)
segs = split_into_segments(summary)
audio_files = generate_all_tts(segs, lang='en', output_dir=str(out_dir))

audio_map = {name: path for name, path, _ in audio_files}
print('audio files:', len(audio_map))

made = 0
for i, ch in enumerate(summary['chapters'][:5]):
    num = ch['number']
    prefix = 'chapter_%s_summary' % num
    keys = [k for k in audio_map if k.startswith(prefix)]
    if not keys:
        print('no audio for', prefix)
        continue
    ap = audio_map[keys[0]]
    sp = shorts_module.make_short(ch, ap, str(out_dir / 'shorts'), scene_index=i, book_title='Atomic Habits')
    print('Short', i + 1, sp)
    made += 1
print('Shorts generated:', made)
