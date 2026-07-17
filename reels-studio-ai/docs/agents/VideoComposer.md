# VideoComposer

**File:** `src/agents/implementations/VideoComposer.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `video-composer` |
| **name** | Video Composer |
| **version** | `1.0.0` |
| **description** | Assembles the final timeline — video, audio, subtitles |
| **status** | Stable |

## Purpose

VideoComposer is the **orchestrator** that assembles all the pieces into a final video timeline. It takes the storyboard, asset plan, voiceover audio, and subtitles and composes the final output.

## Input

```typescript
{
  storyboard: StoryboardResult;
  assetPlan: AssetPlan;
  voiceoverPath: string;
  subtitlePath: string;
  outputPath: string;
  creativeDirection: CreativeDirectionResult;
}
```

## Output (CompositionResult)

```typescript
{
  outputPath: string;
  timeline: TimelineEntry[];
  totalDuration: number;
  audioTracks: AudioTrackInfo[];
}
```

## How It Works

### Timeline Assembly

The composer builds a timeline from:
1. **Video tracks** — one per scene, composed of shots
2. **Audio tracks** — voiceover (primary), background music, sound effects, ambient
3. **Subtitle track** — SRT-based subtitles
4. **Transition track** — transitions between shots

### Dynamic Timing

The composer adjusts timing to:
- Map emotional beats to precise timestamps
- Allow silence/pauses for emphasis (`[BEAT]` markers)
- Speed up/slow down sections for pacing variety
- Align key visual moments with key audio moments

### Subtitle Sophistication

Subtitles are animated:
- Fade in/out
- Positioned dynamically based on visual content
- Key words/phrases color-coded

### Transition Planning

Between each adjacent shot pair:
- Transition type
- Transition duration (0.2–0.8s)
- Audio cross-fade or music cue at transition points

### Audio Layering

Three audio layers:
| Layer | Treatment | Volume |
|-------|-----------|--------|
| Voiceover | Normalized, compressed | -3dB (primary) |
| Background music | Ducking during speech | -20dB during VO, -10dB during pauses |
| Sound effects | At key moments (emphasis, transitions, reveals) | -12dB |

### Output Validation

After composition, validates:
- Total duration matches target (±2%)
- No gaps between shots
- No overlapping audio
- Subtitle timing within shot boundaries
- All asset files exist

## Edge Cases

- If voiceover file is missing → logs warning, proceeds without audio
- If music track fails → continues with just voiceover
- If total duration is off by > 2% → adjusts final shot duration to compensate
