# StoryboardEngine

**File:** `src/agents/implementations/StoryboardEngine.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `storyboard-engine` |
| **name** | Storyboard Engine |
| **version** | `1.0.0` |
| **description** | Optimizes shot plans for diversity, pacing, and production feasibility |
| **status** | Stable |

## Purpose

StoryboardEngine is the **optimization layer** between VisualReasoningEngine and AssetDirector. It takes the raw shot plans and:
1. Enforces diversity constraints (no two consecutive shots too similar)
2. Prevents repetition in shot types, camera movements, and angles
3. Optimizes pacing (longer shots for emotional beats, shorter for transitions)
4. Adds cinematic composition details (rule of thirds, depth layers, leading lines)

## Input

```typescript
{
  visualReasoning: VisualReasoningResult;
  narrative: NarrativeResult;
}
```

## Output (StoryboardResult)

```typescript
{
  scenes: StoryboardScene[];
  globalStats: {
    totalShots: number;
    averageShotDuration: number;
    diversityScore: number;
  };
}
```

A `StoryboardScene` augments `VisualScene` with:
- `subtitleIntegration` — which text appears when, placement, animation
- `motionDesign` — entry/exit animations for each element
- `compositionNotes` — depth layers, leading lines, negative space

## How It Works

### Diversity Enforcement

The engine runs these checks on each scene:

1. **Consecutive shot type check** — no two consecutive shots share the same shot type
2. **Angle diversity** — no more than 30% of shots in a scene share the same camera angle
3. **Shot type coverage** — every scene must have at least one close-up and one wide shot
4. **Movement change** — every 5 shots must include a camera movement change

### Pacing Intelligence

Shot durations are adjusted based on narrative function:
- **Emotional beats** → longer shots (add 1–2s to base duration)
- **Explanatory content** → medium shots (keep base duration)
- **Transition/filler** → shorter shots (subtract 0.5s from base)
- **Key revelations** → extra 1–2 seconds for impact

### Composition Notes

Each shot receives:
- **Depth layers** — foreground, midground, background content
- **Leading lines** — what directs the viewer's eye
- **Negative space** — where is the breathing room
- **Color focus** — what color draws attention

### Subtitle Integration

For each shot, specifies:
- Text content (from matching paragraph)
- Text placement (top, center, bottom, left, right) — chosen to avoid covering key visual elements
- Text animation (fade, slide-up, typewriter, scale-in)
- Sync point (when text appears relative to speech)

### Motion Design

Each animated element gets:
- Entry animation: ease-in, bounce, slide, fade, scale, morph
- Exit animation
- Animation duration
- Easing curve

## Edge Cases

- If a scene has only 1 shot, diversity checks are skipped
- If duration adjustments push a shot below 1.0s, it's clamped to 1.0s
- If all shots in a scene are the same type, the engine inserts a different type mid-scene
