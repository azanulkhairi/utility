import subprocess, json
path = r'output\pipeline_1783417317404_jtyxd\voice.wav'
r = subprocess.run(['ffprobe', '-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', path], capture_output=True, text=True)
d = json.loads(r.stdout)
s = d['streams'][0]
print(f"Voice file: {s['sample_rate']}Hz, {s.get('codec_name','?')}, {d['format']['duration']}s, {int(d['format']['size'])/1024/1024:.1f}MB")
