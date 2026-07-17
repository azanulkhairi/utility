# VisualReasoningEngine

**File:** `src/agents/implementations/VisualReasoningEngine.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `visual-reasoning-engine` |
| **name** | Visual Reasoning Engine |
| **version** | `1.0.0` |
| **description** | Designs shot-by-shot visual plans for each scene |
| **status** | Stable |

## Purpose

VisualReasoningEngine receives narrative scenes and creative direction, then produces a detailed **shot plan** for each scene. It decides what camera angles, movements, shot types, durations, and visual metaphors to use.

## Input

```typescript
{
  narrative: NarrativeResult;
  creativeDirection: CreativeDirectionResult;
}
```

## Output (VisualReasoningResult)

```typescript
{
  scenes: VisualScene[];
}
```

A `VisualScene` contains:
- `sceneId` — matches narrative scene
- `purpose` — narrative function
- `visualAnchor` — central image/concept
- `shots` — array of `Shot[]`
- `colorTreatment` — emotion palette reference
- `typographyMoment` — text-on-screen per scene

A `Shot` contains:
- `shotType` — wide, medium, close-up, extreme close-up, POV, overhead, low angle, high angle, dutch angle
- `cameraMovement` — static, pan, tilt, dolly, track, crane, handheld, steadicam, zoom
- `duration` — short (1–2s), medium (2–4s), long (4–6s), emphasis (6–10s)
- `framing` — centered, rule of thirds, leading lines, symmetry, asymmetric, frame within frame
- `description` — what's happening visually
- `transition` — how we get to this shot
- `emotionalTarget` — the emotion this shot serves

## How It Works

### Scene Template System

The engine uses 5 scene templates, selected per scene based on its purpose:

| Template | For | Shot Count | Pattern |
|----------|-----|------------|---------|
| **hook** | Opening attention-grabber | 4–5 | Medium → Close-up → Wide → Extreme Close-up |
| **concept_intro** | Introducing new ideas | 4–5 | Wide → Medium → Close-up → Detail |
| **explanation** | Explaining concepts | 5–6 | Wide → Medium → Diagram → Close-up → Medium |
| **storytelling** | Narrative/example moments | 5–7 | Establishing → Medium → Close-up → POV → Wide |
| **revelation** | Key insight moments | 4–5 | Build-up → Extreme Close-up → Impact → Wide |
| **conclusion** | Wrapping up | 3–4 | Medium → Close-up → Wide |

### Shot Diversity Rules

Within each scene, shots must vary in:
- Shot type (no two consecutive same type)
- Camera movement (every 3 shots change movement)
- Duration (mix of short/medium/long/emphasis)
- Framing (varied composition)

### Visual Metaphors

For abstract concepts, the engine suggests visual metaphors:
- "The compound effect" → snowball downhill becoming avalanche
- "Systems vs goals" → trellis vs single flower

These are stored in a lookup table and triggered by keywords in the scene text.

### Scene Generation

For each narrative scene:
1. Select template based on scene purpose
2. Generate shots with varied types, movements, and durations
3. Assign transitions between shots (cut, swipe, zoom, fade)
4. Apply color treatment from emotion palette
5. Add typography moment (at least one text-on-screen)

## Edge Cases

- If scene purpose is unknown, defaults to "concept_intro" template
- If a template generates too many shots for the scene duration, shots are merged
- Minimum shot duration floor: 1.0s
- Consecutive shots always differ in at least one dimension (type, movement, or framing)
