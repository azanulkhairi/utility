import json

with open('output/pipeline_1783417317404_jtyxd/asset_plan.json') as f:
    ap = json.load(f)
print(f'Asset plan shots: {len(ap["shots"])}')
sources = {}
types = {}
for s in ap['shots']:
    src = s.get('assetSource', '?')
    sources[src] = sources.get(src, 0) + 1
    at = s.get('assetType', '?')
    types[at] = types.get(at, 0) + 1

print('Asset sources:')
for k, v in sorted(sources.items(), key=lambda x: -x[1]):
    print(f'  {k}: {v}')
print('Asset types:')
for k, v in sorted(types.items(), key=lambda x: -x[1]):
    print(f'  {k}: {v}')

with open('output/pipeline_1783417317404_jtyxd/pipeline_1783417317404_jtyxd/timeline.json') as f:
    tl = json.load(f)
total_shots = sum(len(s['shots']) for s in tl['scenes'])
print(f'\nTimeline shots: {total_shots} across {len(tl["scenes"])} scenes')

# Show first few shots from asset plan
print('\nFirst 5 asset plan shots:')
for s in ap['shots'][:5]:
    print(f'  {s["shotId"]}: {s["assetSource"]} (type={s["assetType"]}, priority={s["priority"]})')
    print(f'    keywords: {s["primaryKeyword"][:80]}')
