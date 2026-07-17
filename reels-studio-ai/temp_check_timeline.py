import json
t = json.load(open(r'D:\Project\reels-studio-ai\output\exec_1783958768869_560libk\timeline.json'))
scenes = t.get('scenes', [])
shots = []
for sc in scenes:
    for s in sc.get('shots', []):
        shots.append(s)
print('Total shots:', len(shots))
print('Total shot dur:', sum(s['duration'] for s in shots), 's')
print('Voiceover dur:', t['voiceover']['duration'], 's')
print('Total duration:', t['totalDuration'], 's')
for s in shots[:5]:
    print(f'  {s["id"]} dur={s["duration"]:.2f}')
