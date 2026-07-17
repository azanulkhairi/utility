import json, glob, os

dirs = sorted([d for d in os.listdir('output') if d.startswith('pipeline_')], reverse=True)
latest = dirs[0]
data = json.load(open(f'output/{latest}/script.json'))
for i, p in enumerate(data['paragraphs']):
    text = p['voice_text'][:100]
    lang = 'EN' if text[:30].count(' ') > 0 and all(ord(c) < 128 and c.isalpha() for c in text[:5] if c.isalpha()) else 'ID'
    print(f'{i+1:2d}. [{p["purpose"]:12s}] {text}')
