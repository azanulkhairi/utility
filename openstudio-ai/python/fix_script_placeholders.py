import json, re, os, sys, subprocess, asyncio
from pathlib import Path

script_path = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\script_fixed.json"
subtitle_path = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\subtitle.srt"
out_wav = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\publish\voiceover_fixed.wav"

data = json.loads(Path(script_path).read_text('utf-8'))

# Regenerate SRT
print("Regenerating subtitle.srt...")
sections = data.get('sections', [])
subtitle_lines = []
sub_num = 1

def time_str(seconds):
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int((seconds % 1) * 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

current_time = 0.0
for s in sections:
    text = s.get('content', s.get('text', ''))
    if not text:
        current_time += s.get('estimatedDuration', s.get('estimated_duration', 5))
        continue

    sentences = [t.strip() for t in re.split(r'(?<=[.!?])\s+', text) if t.strip()]
    if not sentences:
        continue
    est_dur = s.get('estimatedDuration', s.get('estimated_duration', 5))
    dur_per_sentence = est_dur / max(len(sentences), 1)

    for sent in sentences:
        start = current_time
        sent_dur = max(2.0, min(8.0, len(sent) / 8))
        end = start + sent_dur

        subtitle_lines.append(str(sub_num))
        subtitle_lines.append(f"{time_str(start)} --> {time_str(end)}")
        subtitle_lines.append(sent)
        subtitle_lines.append("")

        current_time = end
        sub_num += 1

with open(subtitle_path, 'w', encoding='utf-8') as f:
    f.write('\n'.join(subtitle_lines))
print(f"SRT done: {subtitle_path} ({sub_num-1} entries)")

# Regenerate TTS in chunks
print("\nRegenerating TTS...")
tmp_dir = os.path.join(os.path.dirname(out_wav), "temp")
os.makedirs(tmp_dir, exist_ok=True)

mp3_files = []
for i, s in enumerate(sections):
    text = s.get('content', s.get('text', s.get('voice_text', '')))
    if not text or not text.strip():
        continue
    mp3_path = os.path.join(tmp_dir, f"section_{i:03d}.mp3")
    print(f"[{i+1}/{len(sections)}] {len(text)} chars", end="")

    try:
        import edge_tts
        asyncio.run(asyncio.wait_for(
            edge_tts.Communicate(text.strip(), 'id-ID-ArdiNeural').save(mp3_path),
            timeout=60
        ))
        if os.path.getsize(mp3_path) > 1000:
            mp3_files.append(mp3_path)
            print(" - edge-tts OK")
            continue
    except Exception as e:
        print(f" - edge-tts: {e}", end="")

    try:
        from gtts import gTTS
        gtts_mp3 = mp3_path.replace('.mp3', '_gtts.mp3')
        tts = gTTS(text=text.strip(), lang='id', slow=False)
        tts.save(gtts_mp3)
        mp3_files.append(gtts_mp3)
        print(" -> gTTS OK")
    except Exception as e2:
        print(f" -> gTTS also: {e2}")

if mp3_files:
    concat_list = os.path.join(tmp_dir, "concat_fixed.txt")
    with open(concat_list, 'w') as f:
        for mp3 in mp3_files:
            f.write(f"file '{os.path.basename(mp3)}'\n")

    temp_mp3 = os.path.join(tmp_dir, "combined_fixed.mp3")
    subprocess.run([
        "ffmpeg", "-y", "-f", "concat", "-safe", "0",
        "-i", concat_list, "-c", "copy", temp_mp3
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
