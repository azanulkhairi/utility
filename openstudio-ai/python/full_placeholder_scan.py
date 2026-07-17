import json, re

t = json.load(open(r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\pipeline_1784004870690_suizn\timeline.json'))
s = json.load(open(r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\script_fixed.json'))

sections = s.get('sections', [])
section_texts = [(sec.get('content', sec.get('text', ''))) for sec in sections]

total_brackets = 0
for i, sc in enumerate(t['scenes']):
    name = sc.get('name', '?')[:80]
    shots = sc['shots']
    n_subs = sum(1 for sh in shots if sh.get('subtitles'))
    b_count = 0
    for sh in shots:
        for sub in sh.get('subtitles', []):
            txt = sub.get('text', '')
            b_count += len(re.findall(r'\[.*?\]', txt))
    total_brackets += b_count
    has_b = ' [BRACKETS]' if b_count else ''
    print(f'Scene {i+1}: {name} ({len(shots)} shots, {n_subs} subs){has_b}')
    for j, sh in enumerate(shots[:3]):
        for sub in sh.get('subtitles', []):
            txt = sub.get('text', '')[:120]
            br = re.findall(r'\[.*?\]', txt)
            if br:
                print(f'  Shot {j}: {txt}')

print(f'\nTotal placeholders: {total_brackets}')
print(f'\nSection texts count: {len(section_texts)}')
for i, txt in enumerate(section_texts):
    print(f'  Section {i}: {len(txt)} chars, starts: {txt[:60]}')
