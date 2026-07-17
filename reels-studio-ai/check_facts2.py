import json, os, sys

dirs = sorted([d for d in os.listdir('output') if d.startswith('pipeline_')], reverse=True)
latest = dirs[0]
data = json.load(open(f'output/{latest}/script.json'))

# Show full text of paragraphs 0, 1, 2, 4, 5
for i in [0, 1, 2, 4, 5]:
    p = data['paragraphs'][i]
    t = p['voice_text']
    print(f'=== P{i+1} [{p["purpose"]}] ===')
    print(t[:300])
    print()
