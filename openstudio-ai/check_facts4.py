import json, os

latest = "pipeline_1783576856698_nep2o"
data = json.load(open(f'output/{latest}/script.json'))

for i in [0, 1, 2, 3, 4, 6, 10, 20]:
    if i < len(data['paragraphs']):
        p = data['paragraphs'][i]
        t = p['voice_text']
        print(f'=== P{i+1} [{p["purpose"]}] ===')
        print(t[:300])
        print()
