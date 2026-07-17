import json

d = json.load(open('output/pipeline_1783585688048_zlq8g/visual_plan.json'))
a = d['analyses'][0]

print('=== Step 1: Extract ===')
for k, v in a['step1'].items():
    print(f'  {k}: {v}')

print(f'\n=== Step 2: Category ===')
print(f'  {a["step2"]}')

print(f'\n=== Step 3: Directness ===')
print(f'  canShowDirectly: {a["step3"]["canShowDirectly"]}')
print(f'  reason: {a["step3"]["reason"]}')

print(f'\n=== Step 4: Metaphors ({len(a["step4"])}) ===')
for m in a['step4'][:3]:
    print(f'  - {m["label"]}: {m["description"][:60]}...')

print(f'\n=== Step 5: Top Scores ===')
for s in sorted(a['step5'], key=lambda x: -x['total'])[:3]:
    print(f'  {s["label"]}: total={s["total"]} (B={s["visualBeauty"]}, U={s["easyUnderstanding"]}, A={s["animationPotential"]}, O={s["originality"]}, E={s["emotionalImpact"]}, R={s["retention"]})')

print(f'\n=== Step 6: Best ===')
print(f'  {a["step6"]["label"]} (score={a["step6"]["totalScore"]})')
print(f'  why: {a["step6"]["why"]}')

print(f'\n=== Step 7: Scenes ({len(a["step7"])}) ===')
for s in a['step7']:
    print(f'  [{s["visualStyle"]:15s}] {s["name"][:50]}')

print(f'\n=== All scenes (style-diverse) ===')
seen = set()
for s in d['scenes']:
    style = s['visualStyle']
    mark = '★' if style not in seen else ' '
    seen.add(style)
    print(f'  {mark} [{style:15s}] {s["name"][:50]}')
print(f'\nTotal scenes: {len(d["scenes"])}')
print(f'Unique styles: {len(seen)}: {", ".join(sorted(seen))}')
