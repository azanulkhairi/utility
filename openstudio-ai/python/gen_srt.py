import json, os, subprocess, re, math
from pathlib import Path

script_path = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\script_fixed.json"
out_srt = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\subtitle.srt"
tmp_dir = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\publish\temp"

data = json.loads(Path(script_path).read_text('utf-8'))
sections = data.get('sections', [])

def get_mp3_duration(path):
    if not os.path.exists(path):
        return None
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                       "-of", "csv=p=0", path], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except:
        return None

def time_str(seconds):
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = seconds % 60
    cs = int((s - int(s)) * 1000)
    return f"{h:02d}:{m:02d}:{int(s):02d},{cs:03d}"

# Get per-section duration from MP3 files
section_durations = []
for i in range(len(sections)):
    dur = None
    # Try edge-tts output first (primary), then gtts
    for suffix in ['', '_gtts']:
        mp3 = os.path.join(tmp_dir, f"section_{i:03d}{suffix}.mp3")
        d = get_mp3_duration(mp3)
        if d and d > 0.5:
            dur = d
            break
    if not dur:
        # Estimate from text: ~10 chars/sec for indonesian
        text = sections[i].get('content', sections[i].get('text', ''))
        dur = max(2.0, len(text) / 10)
    section_durations.append(dur)

total_audio = sum(section_durations)
print(f"Total audio: {total_audio:.1f}s ({total_audio/60:.1f} min)")
for i, d in enumerate(section_durations):
    text = sections[i].get('content', sections[i].get('text', ''))
    print(f"  Section {i}: {d:.1f}s -> {text[:50]}...")

# Generate SRT with proper timing
sub_lines = []
sub_num = 1
current_time = 0.0

for i, s in enumerate(sections):
    text = s.get('content', s.get('text', ''))
    if not text:
        current_time += section_durations[i]
        continue
    
    dur = section_durations[i]
    if dur < 0.5:
        current_time += dur
        continue
    
    # Split into proper sentences
    # Handle common Indonesian sentence endings
    sentences = re.split(r'(?<=[.!?])\s+', text)
    sentences = [t.strip() for t in sentences if t.strip()]
    
    if not sentences:
        current_time += dur
        continue
    
    dur_start = current_time
    
    # Distribute duration proportionally across sentences
    total_chars = sum(len(s) for s in sentences)
    for si, sent in enumerate(sentences):
        if not sent:
            continue
        # Duration proportional to char count
        sent_dur = dur * len(sent) / max(total_chars, 1)
        
        # Don't let individual subtitle be too short or too long
        sent_dur = max(1.5, min(sent_dur, 8.0))
        
        # Last sentence in section: fill remaining time
        if si == len(sentences) - 1:
            remaining = dur - (current_time - dur_start)
            if remaining > 0:
                sent_dur = max(sent_dur, remaining)
        
        start = current_time
        end = start + sent_dur
        
        sub_lines.append(str(sub_num))
        sub_lines.append(f"{time_str(start)} --> {time_str(end)}")
        sub_lines.append(sent)
        sub_lines.append("")
        
        current_time = end
        sub_num += 1
    
    # Ensure we advance at least the section duration
    if current_time - (current_time - sum(1 for _ in sentences)) < dur:
        # Pad last sentence to fill remaining time
        pass  # already handled by proportional distribution

# Write SRT
with open(out_srt, 'w', encoding='utf-8') as f:
    f.write('\n'.join(sub_lines))

print(f"\nSRT: {out_srt} ({sub_num-1} entries, {current_time:.1f}s total)")
