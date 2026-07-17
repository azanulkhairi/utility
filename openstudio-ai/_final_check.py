import subprocess, json
path = r'output\pipeline_1783417317404_jtyxd\publish\final_video.mp4'
r = subprocess.run(['ffprobe', '-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', path], capture_output=True, text=True)
d = json.loads(r.stdout)
for s in d['streams']:
    info = f"  #{s['index']}: {s['codec_type']} {s['codec_name']}"
    if s['codec_type'] == 'video':
        info += f" {s['width']}x{s['height']} {s['pix_fmt']} {s['avg_frame_rate']}fps"
    if s['codec_type'] == 'audio':
        info += f" {s['sample_rate']}Hz {s.get('channel_layout','?')}"
    print(info)
print(f"Duration: {d['format']['duration']}s  Size: {float(d['format']['size'])/1024/1024:.1f}MB")
