import json

with open('output/pipeline_1783417317404_jtyxd/storyboard.json') as f:
    sb = json.load(f)

for sc in sb['scenes'][:3]:
    print(f"\n=== Scene {sc.get('sceneId','?')}: {sc.get('name','?')} ({sc.get('totalDuration','?')}s) ===")
    print(f"  Narration: {sc.get('narration','')[:100]}")
    for sh in sc['shots'][:4]:
        print(f"\n  Shot {sh.get('shotId','?')} ({sh.get('duration','?')}s):")
        print(f"    Purpose: {sh.get('purpose','?')}")
        cam = sh.get('camera', '?')
        print(f"    Camera: {cam if isinstance(cam, str) else cam.get('shotType','?')}")
        print(f"    Subject: {sh.get('subject','')[:80]}")
        print(f"    Foreground: {sh.get('foreground','')[:80]}")
        print(f"    Midground: {sh.get('midground','')[:80]}")
        print(f"    Background: {sh.get('background','')[:80]}")
        print(f"    Emotion: {sh.get('emotion','?')}")
