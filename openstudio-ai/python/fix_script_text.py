import json, os, subprocess, asyncio
from pathlib import Path

script_path = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\script_fixed.json"
tmp_dir = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\publish\temp"
out_wav = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\publish\voiceover_fixed.wav"

data = json.loads(Path(script_path).read_text('utf-8'))

def fix_text(text):
    if not text:
        return text
    import re
    # Fix "saja" at start of entire text
    if text.startswith("saja "):
        text = "Coba lihat " + text
    if text.startswith("saja\n"):
        text = "Coba lihat " + text
    # Fix ". saja " mid-text (period followed by lowercase "saja" = sentence continuation)
    text = re.sub(r'\.\s+saja\s+', r'. Coba lihat saja ', text)
    # Fix "X juga mengalami namun berbeda nasibnya" → "X mengalami nasib yang berbeda"
    text = re.sub(r'juga mengalami namun berbeda nasibnya', r'mengalami nasib yang berbeda', text)
    # Fix leftover "juga mengalami namun" pattern
    text = re.sub(r'juga mengalami namun\b', r'mengalami nasib yang berbeda namun', text)
    return text

# Fix all text fields
for s in data.get('sections', []):
    for key in ('content', 'text', 'voice_text'):
        if key in s and s[key]:
            s[key] = fix_text(s[key])

for p in data.get('paragraphs', []):
    if isinstance(p, dict):
        for key in ('content', 'text', 'voice_text'):
            if key in p and p[key]:
                p[key] = fix_text(p[key])

if 'fullScript' in data:
    data['fullScript'] = fix_text(data['fullScript'])

if 'hook' in data:
    data['hook'] = fix_text(data['hook'])

# Save fixed script
with open(script_path, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
print("Script updated")

# Regenerate TTS only for affected sections (1, 9)
lang_voice = {'id': 'id-ID-ArdiNeural'}
sections = data.get('sections', [])
regenerate_indices = {1, 9}  # sections starting with "saja"

for i in regenerate_indices:
    if i >= len(sections):
        continue
    text = sections[i].get('content', sections[i].get('text', ''))
    if not text or not text.strip():
        continue
    
    mp3_path = os.path.join(tmp_dir, f"section_{i:03d}.mp3")
    print(f"Regenerating section {i} ({len(text)} chars)...", end="")
    
    try:
        import edge_tts
        asyncio.run(asyncio.wait_for(
            edge_tts.Communicate(text.strip(), 'id-ID-ArdiNeural').save(mp3_path),
            timeout=60
        ))
        if os.path.getsize(mp3_path) > 1000:
            print(" edge-tts OK")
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
        print(f" gTTS also: {e2}")

# Re-concatenate all section MP3s
print("\nRe-concatenating...")
mp3_files = []
for i in range(len(sections)):
    mp3_path = os.path.join(tmp_dir, f"section_{i:03d}.mp3")
    gtts_path = os.path.join(tmp_dir, f"section_{i:03d}_gtts.mp3")
    if os.path.exists(mp3_path) and os.path.getsize(mp3_path) > 1000:
        mp3_files.append(mp3_path)
    elif os.path.exists(gtts_path) and os.path.getsize(gtts_path) > 1000:
        mp3_files.append(gtts_path)

concat_list = os.path.join(tmp_dir, "concat_final.txt")
with open(concat_list, 'w') as f:
    for mp3 in mp3_files:
        f.write(f"file '{os.path.basename(mp3)}'\n")

temp_mp3 = os.path.join(tmp_dir, "combined_final.mp3")
subprocess.run(["ffmpeg","-y","-f","concat","-safe","0","-i",concat_list,"-c","copy",temp_mp3],
               capture_output=True, check=True)
subprocess.run(["ffmpeg","-y","-i",temp_mp3,
                "-acodec","pcm_s16le","-ar","44100","-ac","1",
                "-af","loudnorm=I=-16:LRA=2:TP=-1.5",
                out_wav], capture_output=True, check=True)

size = os.path.getsize(out_wav)
print(f"Done! {out_wav} ({size/1024/1024:.1f} MB)")
