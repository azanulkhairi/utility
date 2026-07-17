# ExecutiveProducer

**File:** `src/agents/implementations/ExecutiveProducer.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `executive-producer` |
| **name** | Executive Producer |
| **version** | `1.0.0` |
| **description** | Plans what needs to happen — pacing, word count, narration, templates |
| **status** | Stable |

## Purpose

The Executive Producer is the first agent in the pipeline. It receives the raw CLI input (topic, language, duration, type, tone, audience) and produces a **production plan** that all downstream agents reference. It calculates:

- **Narration word count** based on target video duration and WPM for the language
- **Suggested structure type** based on content type
- **Scene count estimate**

It does NOT generate creative content — it produces **metadata and constraints** for the rest of the pipeline.

## Input (ProductionConfig)

```typescript
{
  topic: string;         // Video topic
  keywords?: string[];   // SEO keywords
  targetAudience?: string;
  contentType?: string;  // educational, documentary, entertainment
  outputDir?: string;
  structureType?: string;
  tone?: string;         // informative, inspirational, energetic, calm
  duration?: number;     // Target duration in seconds
  targetLanguage?: string;
}
```

## Output

```json
{
  "productionPlan": {
    "topic": "Kenapa Kita Susah Move On?",
    "narrationEstimate": {
      "totalWords": 780,
      "durationSeconds": 360,
      "wpm": 130
    },
    "sceneEstimate": 8,
    "suggestedStructure": "educational_flow",
    "contentTone": "inspirational"
  }
}
```

## How It Works

1. Receive production config from CLI
2. Look up language WPM table (`id` = 130 wpm, `en` = 150 wpm)
3. Calculate `narrationSeconds = videoDuration * 0.60` (60% speech ratio)
4. Calculate `totalWords = Math.round(narrationSeconds * (wpm / 60))`
5. Estimate scenes: `Math.max(5, Math.ceil(videoDuration / 60))` (one per minute, min 5)
6. Choose structure: `educational` → `educational_flow`, `inspirational` → `hero_journey`, default → `three_act`
7. Save plan as `project.json`

## Edge Cases

- When `duration` is not provided, defaults to 300s (5 minutes)
- Scene estimate has a minimum of 5 scenes regardless of duration
- Language WPM fallback: if language not in table, defaults to 150 wpm

## Downstream Contract

Downstream agents (Research, Script, Narrative) receive `productionPlan` as part of their input context, specifically:
- **ResearchAgent**: uses `topic`, `contentType`, `targetAudience`
- **ScriptAgent**: uses `targetDuration`, `tone`, `language`
