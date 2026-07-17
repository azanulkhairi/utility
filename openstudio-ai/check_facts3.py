import json, os

latest = "pipeline_1783576802005_iczba"
data = json.load(open(f'output/{latest}/script.json'))

for i in [0, 1, 2]:
    p = data['paragraphs'][i]
    t = p['voice_text']
    print(f'=== P{i+1} [{p["purpose"]}] ===')
    print(repr(t[:300]))
    print()
