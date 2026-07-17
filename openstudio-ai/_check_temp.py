import subprocess, json
path = r'output\pipeline_1783417317404_jtyxd\publish\_temp_audio.wav'
import os
if os.path.exists(path):
    r = subprocess.run(['ffprobe', '-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', path], capture_output=True, text=True)
    d = json.loads(r.stdout)
    s = d['streams'][0]
    print(f"TEMP AUDIO: {s['sample_rate']}Hz, {s['codec_name']}, {s.get('codec_tag_string','?')}")
else:
    print("_temp_audio.wav not found (was cleaned up)")
