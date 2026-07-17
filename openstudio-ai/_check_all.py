import subprocess, json
for path in [
    r'output\pipeline_1783417317404_jtyxd\voice.wav',
    r'output\pipeline_1783417317404_jtyxd\publish\final_video.mp4',
]:
    r = subprocess.run(['ffprobe', '-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', path], capture_output=True, text=True)
    d = json.loads(r.stdout)
    print(f"=== {path.split(chr(92))[-1]} ===")
    for s in d['streams']:
        t = s['codec_type']
        print(f"  {t}: {s['codec_name']}", end='')
        if t == 'audio':
            print(f" {s['sample_rate']}Hz {s.get('channel_layout','?')} {s.get('codec_tag_string','?')}", end='')
            print(f" | duration: {d['format']['duration']}s")
        else:
            print(f" | duration: {d['format']['duration']}s")
