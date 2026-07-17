import json

d = json.load(open('output/pipeline_1783585688048_zlq8g/visual_plan.json'))

for i, a in enumerate(d['analyses']):
    if i > 0:  # skip P1 (hook)
        print(f'--- P{i+1} ---')
        print(f'  Narration: {a["narrationSnippet"][:80]}')
        print(f'  Category: {a["step2"]}')
        print(f'  Direct: {a["step3"]["canShowDirectly"]}')
        if a['step4']:
            print(f'  Best metaphor: {a["step6"]["label"]} (score={a["step6"]["totalScore"]})')
        print(f'  Scenes: {len(a["step7"])} styles: {[s["visualStyle"] for s in a["step7"]]}')
        print()
        if i >= 3:
            break
