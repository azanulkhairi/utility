import json
d = json.load(open('output/pipeline_1783598960845_rfecb/script.json'))
print('Total sections:', len(d.get('sections', [])))
print('Total paragraphs:', len(d.get('paragraphs', [])))
print()
for s in d.get('sections', []):
    print(f'  [{s["type"]}] title={s["title"]}')
    print(f'    content={s["content"][:120]}')
    print(f'    duration={s["estimatedDuration"]}')
    print()
