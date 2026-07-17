import json
from pathlib import Path
import subprocess

summary = json.loads(Path("output/summary_Ikigai.json").read_text(encoding="utf-8"))
temp = Path("output/_temp")

segments = []

d = temp / "intro"
for f in sorted(d.glob("*.mp4")):
    segments.append(f)

for ch in summary["chapters"]:
    n = ch["number"]
    for section in ["title", "summary", "example"]:
        pattern = f"chapter_{n}_{section}_part*"
        dirs = sorted(temp.glob(pattern))
        if not dirs:
            dirs = sorted(temp.glob(f"chapter_{n}_{section}"))
        for d in dirs:
            vids = sorted(d.glob("*.mp4"))
            segments.extend(vids)

d = temp / "quote"
for f in sorted(d.glob("*.mp4")):
    segments.append(f)

d = temp / "outro"
for f in sorted(d.glob("*.mp4")):
    segments.append(f)

print(f"Total segments: {len(segments)}")

# Use ffmpeg concat
with open("filelist.txt", "w") as f:
    for s in segments:
        f.write(f"file '{s.resolve().as_posix()}'\n")

bgm = "output/20260627_182508_bgm.wav"
output = "output/Ikigai_final_v3.mp4"

cmd = [
    "ffmpeg", "-y",
    "-f", "concat",
    "-safe", "0",
    "-i", "filelist.txt",
    "-i", bgm,
    "-filter_complex", "[1:a]volume=0.15[a1];[0:a][a1]amix=inputs=2:duration=first",
    "-c:v", "libx264",
    "-preset", "ultrafast",
    "-crf", "23",
    "-c:a", "aac",
    "-b:a", "192k",
    "-pix_fmt", "yuv420p",
    str(output),
]

print("Running ffmpeg...")
subprocess.run(cmd, check=True)
print("Done!")
