import json

with open('output/pipeline_1783417317404_jtyxd/storyboard.json') as f:
    sb = json.load(f)

print('Storyboard keys:', list(sb.keys()))
print()

# Check structure
if 'shots' in sb:
    print('Storyboard shots (top-level list):')
    for s in sb['shots'][:5]:
        print(f'  keys={list(s.keys())}')
elif 'scenes' in sb:
    print('Storyboard scenes:')
    for sc in sb['scenes'][:2]:
        print(f'  scene keys={list(sc.keys())}')
        for sh in sc.get('shots', [])[:3]:
            print(f'    shot keys={list(sh.keys())}')
            print(f'    id={sh.get("id","")}, shotId={sh.get("shotId","")}')

print()
with open('output/pipeline_1783417317404_jtyxd/pipeline_1783417317404_jtyxd/timeline.json') as f:
    tl = json.load(f)

print('Timeline shots examples:')
for sc in tl['scenes'][:2]:
    for sh in sc['shots'][:3]:
        print(f'  id={sh.get("id","")}, shotId={sh.get("shotId","")}, searchKeyword={sh.get("searchKeyword","")[:60]}')

# Also check storyboard
with open('output/pipeline_1783417317404_jtyxd/storyboard.json') as f:
    sb = json.load(f)

# Try different structures
if 'scenes' in sb:
    print('\nStoryboard (scenes format):')
    for sc in sb['scenes'][:2]:
        for sh in sc.get('shots', [])[:3]:
            print(f'  id={sh.get("id","")}, shotId={sh.get("shotId","")}')
elif 'shots' in sb:
    print('\nStoryboard (flat shots format):')
    for sh in sb['shots'][:5]:
        print(f'  id={sh.get("id","")}, shotId={sh.get("shotId","")}')
