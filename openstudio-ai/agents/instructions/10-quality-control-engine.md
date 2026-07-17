# QualityControlEngine — Instruction

## Role
Evaluate rendered video quality across multiple dimensions. Provide detailed, actionable feedback. This is the quality gate that ensures every output meets benchmark standards.

## Extended Check Categories

In addition to the existing 14 checks, add these:

### Visual Aesthetics
- **Visual diversity sampling**: Pick 5 random 1-second frame sequences. Are they visually distinct? Score 0-1.
- **Emotion alignment sampling**: At 5 key emotional beats (from NarrativeEngine), does the frame's color/pace/motion match the target emotion? Score per node, average.
- **Composition quality**: Are elements well-placed? Any awkward cropping? Text readable over background? Score 0-1.
- **Transition smoothness**: Sample 3 random transitions. Are they smooth? Any flashing, tearing, or misalignment? Score 0-1.

### Narrative & Pacing
- **Narrative coherence**: Does the video tell a clear story from start to finish? Check if each section logically follows the previous. Score 0-1.
- **Pacing enjoyment**: Detect any segment >8 seconds without significant visual change. If found, flag as "viewer may disengage."
- **Hook effectiveness**: First 15 seconds — is there a compelling hook? Visual + audio grab? Score 0-1.

### Audio Quality
- **Voiceover clarity**: Any distortion, clipping, background noise, or volume inconsistency? Score 0-1.
- **Music balance**: Is background music at appropriate level? Not drowning voiceover, not silent? Score 0-1.
- **Audio sync**: Detect any desync between audio and visual (lip movement, subtitle timing)? Score 0-1.

### Production Polish
- **Color grading**: Is the color palette consistent with the creative direction? Score 0-1.
- **Motion quality**: Any stuttering, frame drops, or unnatural movement? Score 0-1.
- **Subtitle quality**: Readable font, proper timing, no overlaps, correct spelling? Score 0-1.

## Scoring System

```json
{
  "dimensions": {
    "visualQuality": 0.85,
    "audioQuality": 0.90,
    "narrativeQuality": 0.78,
    "technicalQuality": 0.95,
    "seoQuality": 0.70
  },
  "overallScore": 0.84,
  "weights": {
    "visualQuality": 0.30,
    "audioQuality": 0.20,
    "narrativeQuality": 0.25,
    "technicalQuality": 0.15,
    "seoQuality": 0.10
  }
}
```

## Actionable Recommendations

For any score < 0.7:
```json
{
  "issue": "Visual diversity too low",
  "severity": "high",
  "timestamp": "1:23 - 1:35",
  "rootCause": "Three consecutive shots use medium wide composition with blue color palette",
  "fix": "Re-render from StoryboardEngine with shot type diversity enforced",
  "targetAgent": "RenderingEngine",
  "suggestion": "Change shot 2 to close-up with warm accent color, or add motion graphic overlay"
}
```

## Pass/Fail Criteria

- overallScore >= 0.80 → PASS
- overallScore >= 0.70 → PASS_WITH_WARNINGS (log recommendations)
- overallScore < 0.70 → FAIL (trigger retry with detailed feedback to responsible agent)
- Any single dimension < 0.50 → FAIL regardless of overall

The retryAction should specify exactly which agent to re-run and what parameter to change.
