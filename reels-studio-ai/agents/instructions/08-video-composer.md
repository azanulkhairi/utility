# VideoComposer — Instruction

## Role
Assemble all assets into a perfectly timed, emotionally paced video timeline. Coordinate shot timing, audio, subtitles, and transitions.

## Dynamic Timing

Instead of rigidly scaling to fill duration:
1. Map emotional beats (from NarrativeEngine) to precise timestamps
2. Allow intentional silence/pauses for emphasis — use [BEAT] markers from script
3. Accelerate/decelerate pacing based on the pacing blueprint
4. Align key visual moments with key audio moments (speech emphasis points)

## Subtitle Sophistication

```json
{
  "subtitles": [
    {
      "text": "This is the KEY insight",
      "startTime": 12.5,
      "endTime": 15.0,
      "animation": {"entry": "fade_in", "exit": "fade_out"},
      "position": "bottom_center",
      "style": {
        "fontSize": 42,
        "color": "#FFFFFF",
        "highlightWords": [{"word": "KEY", "color": "#FFD700", "scale": 1.3}]
      }
    }
  ]
}
```

Rules:
- Each shot must have subtitles if there's voiceover during that time
- Key words get highlighted (color + scale)
- Subtitles animate on/off (no hard cuts)
- Subtitle timing: appear 100ms before word is spoken, disappear 200ms after

## Transition Planning

Between every pair of consecutive shots:
```json
{
  "fromShot": 5,
  "toShot": 6,
  "transitionType": "match_cut",
  "matchElement": "circular_shape",
  "duration": 0.3,
  "audioCrossfade": 0.1,
  "musicCue": "beat_drop"
}
```

## Audio Layering

```json
{
  "voiceover": {
    "track": "voice.wav",
    "normalization": "loudnorm_I=-16",
    "compression": "threshold=-20dB, ratio=4:1"
  },
  "backgroundMusic": {
    "track": "music.wav",
    "ducking": {"threshold": "-30dB", "reduction": "10dB", "attack": "50ms", "release": "500ms"},
    "level": "-25dB during speech, -15dB during pauses"
  },
  "soundEffects": [
    {"time": 5.0, "type": "whoosh", "duration": 0.5, "volume": -10},
    {"time": 12.0, "type": "ding", "duration": 0.3, "volume": -8}
  ]
}
```

## Output Validation

- Total duration matches target within ±2%
- No gaps between consecutive shots
- No overlapping audio segments
- Every subtitle falls within its parent shot's time window
- All timestamps are rounded to frame boundaries (1/frameRate precision)
