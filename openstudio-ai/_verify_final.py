import json, os
path = r'output\pipeline_1783417317404_jtyxd\publish\final_video.mp4'
d = json.loads(os.popen(f'ffprobe -v quiet -print_format json -show_format -show_streams "{path}"').read())
for s in d['streams']:
    print(f"  #{s['index']}: {s['codec_type']} {s['codec_name']}", end='')
    if s['codec_type'] == 'video':
        print(f" {s['width']}x{s['height']} {s['pix_fmt']} {s['avg_frame_rate']}fps", end='')
    if s['codec_type'] == 'audio':
        print(f" {s['sample_rate']}Hz {s.get('channel_layout','?')}", end='')
    print()
print(f"Duration: {d['format']['duration']}s  Size: {float(d['format']['size'])/1024/1024:.1f}MB")
