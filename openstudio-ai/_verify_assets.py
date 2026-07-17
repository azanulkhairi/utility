import json, subprocess, os, sys

assets_dir = "output/pipeline_1783417317404_jtyxd/assets"
assets = sorted(os.listdir(assets_dir))

print(f"Found {len(assets)} assets\n")
for a in assets:
    path = os.path.join(assets_dir, a)
    sz = os.path.getsize(path) / 1024
    result = subprocess.run(
        ["ffprobe", "-v", "quiet", "-print_format", "json", "-show_streams", path],
        capture_output=True, text=True
    )
    try:
        data = json.loads(result.stdout)
        vid_info = ""
        aud_info = ""
        for s in data.get("streams", []):
            if s["codec_type"] == "video":
                vid_info = f"{s['codec_name']} {s.get('width','?')}x{s.get('height','?')} {s.get('duration','?')[:6]}s"
            elif s["codec_type"] == "audio":
                aud_info = f"{s['codec_name']}"
        print(f"  {a}: {sz:.0f}KB | {vid_info}" + (f" | audio={aud_info}" if aud_info else ""))
    except:
        print(f"  {a}: {sz:.0f}KB | [ffprobe error]")
