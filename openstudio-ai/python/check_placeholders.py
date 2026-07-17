import json

t = json.load(open(r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\pipeline_1784004870690_suizn\timeline.json'))
s = json.load(open(r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\script_fixed.json'))

# Check all scenes for remaining placeholders
import re
placeholder_count = 0
for i, sc in enumerate(t['scenes']):
    for j, sh in enumerate(sc['shots']):
        for sub in sh.get('subtitles', []):
            text = sub.get('text', '')
            brackets = re.findall(r'\[.*?\]', text)
            if brackets:
                placeholder_count += len(brackets)
                if placeholder_count <= 10:
                    print(f'Scene {i+1}, Shot {j+1}: {brackets} -> {text[:120]}')

print(f'\nTotal remaining placeholders: {placeholder_count}')

# Show sections for reference
print('\nScript sections (first 80 chars):')
sections = s.get('sections', [])
for i, sec in enumerate(sections):
    txt = sec.get('text', '')[:80]
    print(f'  {i+1}: {txt}')
