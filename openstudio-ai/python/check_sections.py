import json

t = json.load(open(r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\pipeline_1784004870690_suizn\timeline.json'))
s = json.load(open(r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\script_fixed.json'))

sections = s.get('sections', [])
for i, sec in enumerate(sections):
    if isinstance(sec, dict):
        txt = sec.get('content', sec.get('text', ''))
    else:
        txt = str(sec)
    print(f'=== Section {i} ===')
    print(txt)
    print()
