import json

with open('output/pipeline_1783417317404_jtyxd/pipeline_1783417317404_jtyxd/timeline.json') as f:
    tl = json.load(f)

for sc in tl['scenes']:
    print(f"\n=== Scene {sc.get('sceneNumber','?')}: {sc.get('name','?')} ===")
    for sh in sc['shots']:
        sid = sh.get('id', '?')
        desc = sh.get('description', 'NO DESCRIPTION')
        at = sh.get('assetType', '?')
        em = sh.get('emotion', '?')
        dur = sh.get('duration', 0)
        st = sh.get('shotType', '?')
        mv = sh.get('movement', 'static')
        print(f"  {sid} ({dur:.1f}s): {at} | {em} | {st} | {mv}")
        print(f"    {desc[:120]}")
