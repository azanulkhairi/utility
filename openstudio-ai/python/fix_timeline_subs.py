"""
Fix timeline.json subtitles:
1. Replace [placeholders] in scenes 1-8 with corrected text from script sections
2. Add subtitle text to scenes 9-15 (currently empty)
"""
import json, re, copy

TIMELINE = r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\pipeline_1784004870690_suizn\timeline.json'
SCRIPT = r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\script_fixed.json'

t = json.load(open(TIMELINE))
s = json.load(open(SCRIPT))
sections = [sec.get('content', sec.get('text', '')) for sec in s.get('sections', [])]

# Helper: create subtitle entries for a shot
def make_sub(text, shot_duration):
    """Simple single subtitle for entire shot duration."""
    return [{
        "index": 0,
        "text": text,
        "startTime": 0,
        "endTime": shot_duration,
        "animation": {"entry": "fade_in", "exit": "fade_out"},
        "position": "bottom",
        "style": {"fontSize": 36, "color": "#FFFFFF"},
        "highlightWords": []
    }]

def split_text_across_shots(text, n_shots):
    """Split text into n_shots roughly equal chunks, word-boundary aware."""
    words = text.split()
    if not words:
        return [""] * n_shots
    total = len(words)
    chunks = []
    start = 0
    for i in range(n_shots):
        end = int((i + 1) * total / n_shots)
        chunk = " ".join(words[start:end])
        chunks.append(chunk)
        start = end
    return chunks

# Scene-to-section mapping (from content analysis + scene descriptions)
scenes_to_sections = {
    0: 0,   # Scene 1 → Hook
    1: 1,   # Scene 2 → Insinyur
    2: 2,   # Scene 3 → Pedagang
    3: 3,   # Scene 4 → Atlet
    4: 4,   # Scene 5 → Bukan berarti...
    5: 5,   # Scene 6 → Stanford study
    6: 6,   # Scene 7 → Penelitian psikologis
    7: 7,   # Scene 8 → Tapi sebelum...
    8: 8,   # Scene 9 → Budi
    9: 9,   # Scene 10 → Rina
    10: 10, # Scene 11 → Puzzle
    11: 11, # Scene 12 → Namun pendekatan...
    12: 12, # Scene 13 → Yang mengejutkan...
    13: 13, # Scene 14 → Tantangan
    14: (14, 15), # Scene 15 → Jadi + CTA combined
}

# ── Phase 1: Fix placeholders in scenes 1-8 ──
fixes = [
    # Scene 4 (atlet/olahraga → different outcomes)
    (3, '[situasi kontras]', 'mengalami nasib yang berbeda'),
    (3, '[entitas yang', 'kampus yang'),
    # Shot 2 has "sama]" on separate line — already fixed via [entitas yang
    (3, 'sama]', 'sama]'),  # no change needed, just to catch context
    
    # Scene 5 (placeholder names and details)
    (4, '[nama baru]', 'seorang pengusaha muda bernama Budi'),
    (4, '[profesi]', 'lulusan teknik informatika'),
    (4, '[hasil]', 'membangun aplikasi edukasi'),
    (4, '[waktu]', 'enam bulan'),
    (4, '[pelajaran]', 'prinsip fundamental ini'),
    
    # Scene 6 (alasan and insight)
    (5, '[alasan]', 'terlalu fokus pada teori tanpa validasi pasar'),
    (5, '[insight baru]', 'keberanian untuk gagal dan belajar dari kesalahan'),
]

for scene_idx, placeholder, replacement in fixes:
    scene = t['scenes'][scene_idx]
    for shot in scene['shots']:
        for sub in shot.get('subtitles', []):
            if placeholder in sub.get('text', ''):
                sub['text'] = sub['text'].replace(placeholder, replacement)

# ── Phase 2: Add subtitles to scenes 9-15 ──
for scene_idx in range(8, 15):  # Scenes 9-15 (0-indexed: 8-14)
    scene = t['scenes'][scene_idx]
    section_idx = scenes_to_sections[scene_idx]
    n_shots = len(scene['shots'])
    
    # Get section text
    if isinstance(section_idx, tuple):
        # Multiple sections combined
        text = ' '.join(sections[i] for i in section_idx if i < len(sections))
    else:
        text = sections[section_idx] if section_idx < len(sections) else ''
    
    if not text.strip():
        continue
    
    # Split text across shots
    fragments = split_text_across_shots(text, n_shots)
    
    for shot_idx, shot in enumerate(scene['shots']):
        dur = shot.get('duration', 5.0)
        shot['subtitles'] = make_sub(fragments[shot_idx], dur)

# ── Verify ──
total_brackets = 0
for i, sc in enumerate(t['scenes']):
    for sh in sc['shots']:
        for sub in sh.get('subtitles', []):
            total_brackets += len(re.findall(r'\[.*?\]', sub.get('text', '')))

empty_subs = sum(1 for sc in t['scenes'] for sh in sc['shots'] if not sh.get('subtitles'))
print(f'Remaining placeholders: {total_brackets}')
print(f'Shots without subtitles: {empty_subs}')

# ── Save ──
out_path = TIMELINE.replace('timeline.json', 'timeline_fixed.json')
with open(out_path, 'w', encoding='utf-8') as f:
    json.dump(t, f, ensure_ascii=False, indent=2)
print(f'Saved: {out_path}')
