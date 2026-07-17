# AssetDirector

**File:** `src/agents/implementations/AssetDirector.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `asset-director` |
| **name** | Asset Director |
| **version** | `1.0.0` |
| **description** | Selects and describes visual assets needed for each shot |
| **status** | Stable |

## Purpose

AssetDirector takes the optimized storyboard and determines **what visual assets** are needed for each shot. It scores 8 asset types per shot and selects the best match based on concept, emotion, and production feasibility.

## Input

```typescript
{
  storyboard: StoryboardResult;
  creativeDirection: CreativeDirectionResult;
}
```

## Output (AssetPlan)

```typescript
{
  shots: ShotAssetPlan[];
  globalAssetList: GlobalAsset[];
}
```

A `ShotAssetPlan` contains:
- `assetType` — footage, motionGraphic, diagram, stopMotion, aiVideo, text
- `assets` — `Asset[]` each with: subject, action, style, colorScheme, compositionNotes, lighting, referenceImages
- `generationPrompt` — text-to-image/video prompt
- `fallbackChain` — simpler alternatives if generation fails

## Asset Types Scored

| Asset Type | When Used | Weight |
|-----------|-----------|--------|
| **footage** | Real-world scene representation | Moderate |
| **motionGraphic** | Abstract concepts, data visualization | High for educational |
| **diagram** | Systems, flows, relationships | High for technical |
| **stopMotion** | Metaphorical, artistic sequences | Low (special use) |
| **aiVideo** | Dream-like, transitional sequences | Low (costly) |
| **text** | Key quotes, emphasis moments | Always |

## How It Works

### Scoring System

For each shot, the engine scores each asset type (0–10):
- **Concept match** — does this asset convey the shot's concept?
- **Emotion match** — does the style match emotional target?
- **Visual continuity** — does it match adjacent shots?
- **Production feasibility** — can we generate it?

The highest-scoring asset type is selected.

### Asset Description

Selected assets include:
- **Subject** — main visual element
- **Action** — what's happening
- **Style** — illustration, 3D, photograph, diagram, animation
- **Color scheme** — specific colors for this asset
- **Composition notes** — element placement
- **Lighting** — mood lighting (warm, cold, dramatic, soft)
- **Reference images** — text descriptions of 2–3 reference styles

### Generation Prompts

For AI-generated assets, the director produces:
- Detailed text-to-image/video prompt
- Negative prompt (what to avoid)
- Style reference (e.g., "in the style of Kurzgesagt, flat 2D illustration, clean lines")

### Fallback Chain

If generation fails, the engine defines simpler alternatives:
1. Simpler version of the same concept (fewer elements)
2. Text-only alternative
3. Stock footage approximation

## Edge Cases

- Unknown concept → defaults to text-only asset type
- If all assets score < 3, falls back to `text` as the universal fallback
- Global asset list deduplicates identical assets across shots
