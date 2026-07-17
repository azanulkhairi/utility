import asyncio, json, os, sys, subprocess
from pathlib import Path

script_path = sys.argv[1] if len(sys.argv) > 1 else r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\script.json"
out_wav = sys.argv[2] if len(sys.argv) > 2 else r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\publish\voiceover.wav"
lang = sys.argv[3] if len(sys.argv) > 3 else 'id'

lang_voice = {'id': 'id-ID-ArdiNeural', 'en': 'en-US-JennyNeural'}
voice = lang_voice.get(lang, 'id-ID-ArdiNeural')

tmp_dir = os.path.join(os.path.dirname(out_wav), "temp")
os.makedirs(tmp_dir, exist_ok=True)

data = json.loads(Path(script_path).read_text('utf-8'))
sections = data.get('sections', [])
if not sections:
    paragraphs = data.get('paragraphs', data.get('content', ''))
    if isinstance(paragraphs, str):
        sections = [{'content': paragraphs}]
    elif isinstance(paragraphs, list):
        sections = [{'content': p if isinstance(p, str) else p.get('content', p.get('text', ''))} for p in paragraphs]

print(f"Total sections: {len(sections)}")

mp3_files = []
for i, s in enumerate(sections):
    text = s.get('content', s.get('text', s.get('voice_text', '')))
    if not text or not text.strip():
        continue
    mp3_path = os.path.join(tmp_dir, f"section_{i:03d}.mp3")
    print(f"[{i+1}/{len(sections)}] {len(text)} chars -> {os.path.basename(mp3_path)}")
    generated = False

    # Try edge-tts
    try:
        import edge_tts
        asyncio.run(asyncio.wait_for(
            edge_tts.Communicate(text.strip(), voice).save(mp3_path),
            timeout=60
        ))
        if os.path.getsize(mp3_path) > 1000:
            mp3_files.append(mp3_path)
            print(f"  edge-tts OK")
            generated = True
    except Exception as e:
        print(f"  edge-tts: {e}")

    # Fallback to gTTS
    if not generated:
        try:
            from gtts import gTTS
            gtts_mp3 = mp3_path.replace('.mp3', '_gtts.mp3')
            tts = gTTS(text=text.strip(), lang=lang, slow=False)
            tts.save(gtts_mp3)
            mp3_files.append(gtts_mp3)
            print(f"  gTTS OK")
            generated = True
        except Exception as e2:
            print(f"  gTTS: {e2}")

if mp3_files:
    concat_list = os.path.join(tmp_dir, "concat.txt")
    with open(concat_list, 'w') as f:
        for mp3 in mp3_files:
            f.write(f"file '{os.path.basename(mp3)}'\n")

    temp_mp3 = os.path.join(tmp_dir, "combined.mp3")
    print(f"Concatenating {len(mp3_files)} files...")
    subprocess.run([
        "ffmpeg", "-y", "-f", "concat", "-safe", "0",
        "-i", concat_list,
        "-c", "copy",
        temp_mp3
    ], capture_output=True, check=True)

    subprocess.run([
        "ffmpeg", "-y", "-i", temp_mp3,
        "-acodec", "pcm_s16le", "-ar", "44100", "-ac", "1",
        "-af", "loudnorm=I=-16:LRA=2:TP=-1.5",
        out_wav
    ], capture_output=True, check=True)

    size = os.path.getsize(out_wav)
    print(f"\nDone! {out_wav} ({size/1024/1024:.1f} MB)")
else:
    print("No audio generated!")
