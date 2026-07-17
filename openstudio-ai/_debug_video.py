import subprocess, json
path = r'output\pipeline_1783417317404_jtyxd\publish\final_video.mp4'
r = subprocess.run(['ffprobe', '-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', path], capture_output=True, text=True)
d = json.loads(r.stdout)
for s in d['streams']:
    print(json.dumps({k: s[k] for k in ['index','codec_type','codec_name','sample_rate','channel_layout','profile','width','height','pix_fmt','avg_frame_rate'] if k in s}, indent=2))
