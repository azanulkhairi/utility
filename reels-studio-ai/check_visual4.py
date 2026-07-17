import json

d = json.load(open('output/pipeline_1783586194264_nk4yq/visual_plan.json'))

# Look at first metaphor paragraph (index 7 = P8)
analysis = d['analyses'][7]
print('P8 step2:', analysis['step2'])
print('step7 scenes:')
for i, s in enumerate(analysis['step7']):
    print(f'  {i}: {s["name"]} -> {s["visualStyle"]}')

# Also check final scenes
print('\nFinal scenes (from diversity filter):')
from collections import Counter
styles = [s['visualStyle'] for s in d['scenes']]
cnt = Counter(styles)
for k, v in cnt.most_common():
    print(f'  {k}: {v}')
print(f'Total scenes: {len(d["scenes"])}')
