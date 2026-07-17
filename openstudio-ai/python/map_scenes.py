import json, re

t = json.load(open(r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\pipeline_1784004870690_suizn\timeline.json'))
s = json.load(open(r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\script_fixed.json'))

sections = s.get('sections', [])
section_texts = [(sec.get('content', sec.get('text', ''))) for sec in sections]

# Print each scene's first shot subtitle + scene name, so we can map
for i, sc in enumerate(t['scenes']):
    name = sc.get('name', '?')[:80]
    first_sub = sc['shots'][0].get('subtitles', [{}])[0].get('text', '')[:100] if sc['shots'] else '?'
    print(f'Scene {i+1}: [{name}] -> "{first_sub}"')
