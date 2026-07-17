import subprocess, json
paths = [
    r'output\pipeline_1783417317404_jtyxd\publish\test_direct.mp4',
    r'output\pipeline_1783417317404_jtyxd\publish\final_video.mp4',
]
for path in paths:
    r = subprocess.run(['ffprobe', '-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', path], capture_output=True, text=True)
    d = json.loads(r.stdout)
    name = path.split('\\')[-1]
    for s in d['streams']:
        if s['codec_type'] == 'audio':
            print(f"{name}: {s['sample_rate']}Hz {s.get('codec_name','?')}")
