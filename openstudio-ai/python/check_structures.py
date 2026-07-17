import json

t = json.load(open(r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\pipeline_1784004870690_suizn\timeline.json'))
s = json.load(open(r'D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\script_fixed.json'))

print('Timeline scenes:', len(t['scenes']))
for i, sc in enumerate(t['scenes'][:5]):
    name = sc.get('name', '?')
    dur = sc.get('duration', 0)
    nshots = len(sc['shots'])
    print(f'  Scene {i+1}: {name} ({nshots} shots, {dur:.1f}s)')
    for j, sh in enumerate(sc['shots'][:3]):
        subs = sh.get('subtitles', [])
        text = subs[0]['text'] if subs else '(no subs)'
        print(f'    Shot {j+1}: {text[:100]}')

print('---')

sections = s.get('sections', s.get('body', []))
if isinstance(sections, str):
    print('Script body (str, not sections)')
    print(sections[:200])
else:
    print('Script sections:', len(sections))
    for i, sec in enumerate(sections[:8]):
        if isinstance(sec, dict):
            txt = sec.get('text', sec.get('content', ''))
        else:
            txt = str(sec)
        print(f'  Section {i+1}: {txt[:100]}')
