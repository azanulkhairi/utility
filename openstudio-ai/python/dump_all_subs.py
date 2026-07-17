import json, re

t = json.load(open(r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\pipeline_1784004870690_suizn\timeline.json'))
s = json.load(open(r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\script_fixed.json'))
sections = s.get('sections', [])
section_texts = [(sec.get('content', sec.get('text', ''))) for sec in sections]

# Print ALL subtitle text for ALL scenes
for i, sc in enumerate(t['scenes']):
    name = sc.get('name', '?')[:80]
    print(f'\n=== Scene {i+1}: {name} ({len(sc["shots"])} shots) ===')
    for j, sh in enumerate(sc['shots']):
        subs = sh.get('subtitles', [])
        if subs:
            for sub in subs:
                txt = sub.get('text', '')
                br = re.findall(r'\[.*?\]', txt)
                marker = ' <<<' if br else ''
                print(f'  Shot {j}: [{txt[:130]}]{marker}')
        else:
            print(f'  Shot {j}: [NO SUBTITLES]')
