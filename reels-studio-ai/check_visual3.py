import json

d = json.load(open('output/pipeline_1783586057162_59z38/visual_plan.json'))

prev_cat = None
for i, a in enumerate(d['analyses']):
    cat = a['step2']
    if cat != prev_cat:
        print(f'\n--- P{i+1} (category changed to {cat}) ---')
        prev_cat = cat
    print(f'  P{i+1}: {cat:14s} direct={a["step3"]["canShowDirectly"]:5} ' +
          (f'metaphor={a["step6"]["label"]:20s}' if a['step4'] else 'real-world footage') +
          f' styles={[s["visualStyle"] for s in a["step7"]]}')

print(f'\nTotal scenes: {len(d["scenes"])}')

# Count by style
from collections import Counter
styles = [s['visualStyle'] for s in d['scenes']]
for style, count in Counter(styles).most_common():
    print(f'  {style}: {count}')
