import json, os

dirs = sorted([d for d in os.listdir('output') if d.startswith('pipeline_')], reverse=True)
latest = dirs[0]
data = json.load(open(f'output/{latest}/script.json'))

# Show full text of paragraphs 3, 5, 8, 12, and 36
for idx in [2, 4, 7, 11, 35]:
    p = data['paragraphs'][idx]
    print(f'=== P{idx+1} [{p["purpose"]}] ===')
    print(p['voice_text'])
    print()
