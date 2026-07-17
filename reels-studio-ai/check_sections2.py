import json
d = json.load(open('output/pipeline_1783601756498_yqc4a/script.json'))
print('Sections:', len(d.get('sections', [])))
print('Paragraphs:', len(d.get('paragraphs', [])))
print()
for s in d.get('sections', []):
    print(f'  [{s["type"]}] title={s["title"]}')
    print(f'    content={s["content"][:140]}')
    print(f'    dur={s["estimatedDuration"]}')
    print()
