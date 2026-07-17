# QualityControlEngine

**File:** `src/agents/implementations/QualityControlEngine.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `quality-control-engine` |
| **name** | Quality Control Engine |
| **version** | `1.0.0` |
| **description** | Assesses video quality across multiple dimensions |
| **status** | Stable |

## Purpose

QualityControlEngine evaluates the completed video (and its metadata) across 14+ quality dimensions, producing a 0–1 overall score and an array of actionable improvement suggestions.

## Input

```typescript
{
  script: ScriptResult;
  narrative: NarrativeResult;
  storyboard: StoryboardResult;
  creativeDirection: CreativeDirectionResult;
  visualReasoning: VisualReasoningResult;
  assetPlan: AssetPlan;
  composition: CompositionResult;
  outputPath: string;
}
```

## Output (QualityReport)

```typescript
{
  overallScore: number;        // 0-1
  dimensionScores: {
    visual: number;            // 0-1
    audio: number;             // 0-1
    narrative: number;         // 0-1
    technical: number;         // 0-1
    seo: number;               // 0-1
  };
  checks: QualityCheck[];      // All checks with pass/fail
  recommendations: string[];   // Actionable items for scores < 0.7
}
```

## Checks Performed

### Original 14 Checks

| # | Check | What It Verifies |
|---|-------|-----------------|
| 1 | HasScript | Script exists, has content |
| 2 | HasNarrative | Narrative exists, has acts |
| 3 | HasStoryboard | Storyboard exists, has scenes |
| 4 | ShotCount | ≥ 10 total shots |
| 5 | CreativeDirection | Creative direction exists |
| 6 | VisualReasoning | Visual reasoning exists |
| 7 | AssetPlan | Asset plan exists |
| 8 | Composition | Composition result exists |
| 9 | OutputFile | Output video file exists on disk |
| 10 | FileSize | Video file > 100KB |
| 11 | DurationMatch | Duration within 10% of target |
| 12 | HasEmotionalArc | Min 3 emotional beats |
| 13 | HookPresent | Script has hook section |
| 14 | CTAPresent | Script has call to action |

### Extended Checks

| # | Check | What It Verifies |
|---|-------|-----------------|
| 15 | VisualDiversity | No two adjacent shots are visually similar |
| 16 | EmotionAlignment | Visual emotion matches script emotion at each timestamp |
| 17 | NarrativeCoherence | Coherent story from start to finish |
| 18 | AudioClarity | Voiceover clear, no distortion |
| 19 | PacingEnjoyment | No gap > 8s without visual change |
| 20 | SubtitleQuality | Subtitles readable, correct timing, no spelling errors |
| 21 | MetadataCompleteness | Title, description, tags, chapters complete |

## How Scoring Works

Each dimension is scored independently:
- **Visual (0–1):** Based on shot diversity, emotion alignment, visual quality
- **Audio (0–1):** Based on audio clarity, volume, noise level
- **Narrative (0–1):** Based on emotional arc quality, hook strength, CTA presence
- **Technical (0–1):** Based on file existence, size, duration match, rendering quality
- **SEO (0–1):** Based on metadata completeness, keyword optimization

**Overall Score** = weighted average:
```
Overall = Visual×0.25 + Audio×0.15 + Narrative×0.30 + Technical×0.20 + SEO×0.10
```

## Recommendations

For any dimension scoring < 0.7:
- Generates specific, actionable fix
- Includes exact timestamp of issue (if applicable)
- Suggests which agent should re-process and what to change

Example:
```
[Visual] Score: 0.45 — Shots 4-7 in Scene 3 are all medium shots with no camera movement.
         Fix: VisualReasoningEngine should add shot type and movement variety.
         Timestamp: 0:45-1:20
```

## Edge Cases

- If output file doesn't exist → technical score = 0
- If narrative has no acts → narrative score = 0
- All checks must at least be attempted; missing data scores 0 for that dimension
