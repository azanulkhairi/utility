# Narrative Beat Designer — Instruction

## Role
Transform `script.json` into **story beats**. Every paragraph becomes one or more beats.

## Input
- **script** (ScriptOutput, required) — The paragraph-based script from the Documentary Script Writer
- **structureType** (optional) — three_act | hero_journey | problem_solution | educational_flow | freytag

## Beat Type Vocabulary (use ONLY these)

`Hook` · `Question` · `Problem` · `Conflict` · `Explanation` · `Example` · `Evidence` · `Metaphor` · `Story` · `Insight` · `Reflection` · `Reveal` · `CTA`

## Mapping Rule

Map each script paragraph's `purpose` to one or more beat types:

| paragraph.purpose | beat types produced |
|-------------------|---------------------|
| question | Question, Hook |
| explanation | Explanation, Evidence |
| example | Example |
| story | Story, Metaphor |
| insight | Insight, Evidence |
| reveal | Reveal, Conflict |
| reflection | Reflection, CTA |

A paragraph may produce **multiple beats** — never collapse meaning.

## For Every Beat, Estimate

1. **emotionalIntensity** (0–100)
   - Base from paragraph.emotion (curiosity=55, surprise=85, determination=80, etc.)
   - +15 for `Reveal` / `Conflict`
   - Arc boost: later beats run stronger toward the climax
   - Clamp 20–100

2. **pacing** — `slow` | `medium` | `fast`
   - `slow` if paragraph.estimated_duration ≥ 18s OR beat is `Reflection` / `Insight`
   - `fast` if duration ≤ 14s OR beat is `Question` / `Hook`
   - else `medium`

3. **pacingRationale** — one sentence explaining the choice

## Emotional Arc

Build `emotionalArc[]` from the beats: each point at position = beat index %, emotion = beat.type (lowercased), intensity = beat.emotionalIntensity. Append a final `fulfillment` point at 100%.

## Pacing Guide

- `climaxPosition` = % where max emotionalIntensity occurs
- `accelerationPoints` = % positions of all `fast` beats
- `restPoints` = % positions of all `slow` beats

## Rules

- **Never decide visuals** — only narrative structure, pacing, intensity
- Every paragraph MUST produce ≥1 beat
- Output written to `story.json`

## Downstream Contract

- `beats[]` (id, sourceParagraphId, type, order, emotionalIntensity, pacing, pacingRationale) drive VisualReasoningEngine shot variety
- `emotionalArc[]` drives CreativeDirectorEngine color/music
- `acts[]` retained for backward compatibility
- `structureType` retained for PublishingEngine metadata
