import json, os, subprocess, asyncio, re
from pathlib import Path

script_path = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\script_fixed.json"
tmp_dir = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\publish\temp"
out_wav = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\publish\voiceover_fixed.wav"

data = json.loads(Path(script_path).read_text('utf-8'))

# Track replacements to give each occurrence a unique name
name_counter = 0
name_pool = ["Budi", "Rina", "Dewi", "Adi", "Sari", "Dimas", "Fitri", "Bayu"]

def fix_dup_names(text):
    global name_counter
    if not text:
        return text
    # Replace ALL occurrences in one pass to avoid re-replacing
    count = text.count("bernama Andi")
    if count == 0:
        return text
    result = text
    for _ in range(count):
        name = name_pool[name_counter % len(name_pool)]
        name_counter += 1
        result = result.replace("bernama Andi", f"bernama {name}", 1)
    return result

# Fix all text fields
for s in data.get('sections', []):
    for key in ('content', 'text', 'voice_text'):
        if key in s and s[key]:
            s[key] = fix_dup_names(s[key])

for p in data.get('paragraphs', []):
    if isinstance(p, dict):
        for key in ('content', 'text', 'voice_text'):
            if key in p and p[key]:
                p[key] = fix_dup_names(p[key])

if 'fullScript' in data:
    data['fullScript'] = fix_dup_names(data['fullScript'])

if 'hook' in data:
    data['hook'] = fix_dup_names(data['hook'])

with open(script_path, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
print(f"Fixed {name_counter} occurrences of 'Andi'")

# Regenerate TTS for affected sections
sections = data.get('sections', [])
for i in range(len(sections)):
    text = sections[i].get('content', sections[i].get('text', ''))
    if 'Andi' in text or any(n in text for n in name_pool):
        if i in (8, 9):  # known affected sections
            mp3_path = os.path.join(tmp_dir, f"section_{i:03d}.mp3")
            print(f"Regen section {i}: {len(text)} chars...", end="")
            try:
                import edge_tts
                asyncio.run(asyncio.wait_for(
                    edge_tts.Communicate(text.strip(), 'id-ID-ArdiNeural').save(mp3_path),
                    timeout=60
                ))
                if os.path.getsize(mp3_path) > 1000:
                    print(" OK")
                    continue
            except Exception as e:
                print(f" edge-tts: {e}", end="")
            try:
                from gtts import gTTS
                gtts_mp3 = mp3_path.replace('.mp3', '_gtts.mp3')
                tts = gTTS(text=text.strip(), lang='id', slow=False)
                tts.save(gtts_mp3)
                print(" gTTS OK")
            except Exception as e2:
                print(f" gTTS: {e2}")

# Re-concatenate
mp3_files = []
for i in range(len(sections)):
    for suffix in ['', '_gtts']:
        path = os.path.join(tmp_dir, f"section_{i:03d}{suffix}.mp3")
        if os.path.exists(path) and os.path.getsize(path) > 1000:
            mp3_files.append(path)
            break

concat_list = os.path.join(tmp_dir, "concat_names.txt")
with open(concat_list, 'w') as f:
    for mp3 in mp3_files:
        f.write(f"file '{os.path.basename(mp3)}'\n")

temp_mp3 = os.path.join(tmp_dir, "combined_names.mp3")
subprocess.run(["ffmpeg","-y","-f","concat","-safe","0","-i",concat_list,"-c","copy",temp_mp3],
               capture_output=True, check=True)
subprocess.run(["ffmpeg","-y","-i",temp_mp3,
                "-acodec","pcm_s16le","-ar","44100","-ac","1",
                "-af","loudnorm=I=-16:LRA=2:TP=-1.5",
                out_wav], capture_output=True, check=True)

size = os.path.getsize(out_wav)
print(f"Done! {out_wav} ({size/1024/1024:.1f} MB)")
