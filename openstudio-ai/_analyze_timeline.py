import json

with open('output/pipeline_1783417317404_jtyxd/pipeline_1783417317404_jtyxd/timeline.json') as f:
    tl = json.load(f)

print(f'Total scenes: {len(tl["scenes"])}')
total_shots = 0
for sc in tl['scenes']:
    total_shots += len(sc['shots'])
print(f'Total shots: {total_shots}')
print()

asset_types = {}
for sc in tl['scenes']:
    for sh in sc['shots']:
        at = sh.get('assetType', '?')
        asset_types[at] = asset_types.get(at, 0) + 1

print('Asset types in timeline:')
for k, v in sorted(asset_types.items(), key=lambda x: -x[1]):
    print(f'  {k}: {v}')

print()
print('All timeline shots:')
for sc in tl['scenes']:
    sn = sc.get('name', '?')
    snum = sc.get('sceneNumber', '?')
    for sh in sc['shots']:
        sid = sh.get('id', '?')
        at = sh.get('assetType', '?')
        em = sh.get('emotion', '?')
        dur = sh.get('duration', 0)
        kw = sh.get('searchKeyword', '')[:70]
        st = sh.get('shotType', '?')
        mv = sh.get('movement', 'static')
        print(f'  {sid}: {at}, {em}, {dur:.1f}s, {st}, {mv}')
        print(f'    kw: {kw}')
