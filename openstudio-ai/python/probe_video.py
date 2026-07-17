import json, os, subprocess

path = r"D:\Project\openstudio-ai\output\pipeline_1784004870690_suizn\publish\final_video_fixed.mp4"
# Also probe duration
dur = subprocess.run(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",path],capture_output=True,text=True).stdout.strip()
probe = subprocess.run(["ffprobe","-v","quiet","-print_format","json","-show_streams",path],
                      capture_output=True, text=True)
d = json.loads(probe.stdout)
for s in d["streams"]:
    ct = s.get("codec_type","?")
    if ct == "video":
        print(f"Video: {s['codec_name']} {s.get('width')}x{s.get('height')} {s.get('r_frame_rate','?')}fps")
    elif ct == "audio":
        print(f"Audio: {s['codec_name']} {s.get('sample_rate')}Hz {s.get('channels')}ch")

size_mb = os.path.getsize(path) / 1024 / 1024
print(f"Duration: {float(dur)/60:.1f} min / {float(dur):.0f}s")
print(f"Size: {size_mb:.1f} MB")
