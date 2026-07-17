import subprocess, json
path = r'output\pipeline_1783417317404_jtyxd\publish\final_video.mp4'
r = subprocess.run(['ffprobe', '-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', path], capture_output=True, text=True)
d = json.loads(r.stdout)
for s in d['streams']:
    if s['codec_type'] == 'audio':
        print(f"  sample_rate: {s['sample_rate']}Hz")
        print(f"  codec: {s['codec_name']}")
        print(f"  channels: {s.get('channels','?')} ({s.get('channel_layout','?')})")
