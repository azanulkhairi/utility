import json
from moviepy import VideoFileClip
s = json.load(open('output/Atomic Habits/summary.json', encoding='utf-8'))
print('=== POINTS (subtitle shorts) ===')
for ch in s['chapters']:
    print('  %s: %s' % (ch['title'], ch.get('point', '')))
print()
v = VideoFileClip('output/Atomic Habits/shorts/short_00.mp4')
print('short_00:', v.size, round(v.duration, 1), 's')
v.save_frame('output/_short_final.png', t=8.0)
v.close()
print('frame saved')
