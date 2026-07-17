import subprocess, json
path = r'output\pipeline_1783417317404_jtyxd\publish\test_direct.mp4'
r = subprocess.run(['ffprobe', '-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', path], capture_output=True, text=True)
d = json.loads(r.stdout)
for s in d['streams']:
    if s['codec_type'] == 'audio':
        print(f"  Audio: {json.dumps(s, indent=2)}")
