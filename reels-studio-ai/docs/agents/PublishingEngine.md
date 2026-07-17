# PublishingEngine

**File:** `src/agents/implementations/PublishingEngine.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `publishing-engine` |
| **name** | Publishing Engine |
| **version** | `1.0.0` |
| **description** | Generates YouTube-ready metadata and packaging |
| **status** | Stable |

## Purpose

PublishingEngine generates the **metadata layer** — titles, descriptions, tags, thumbnail directions, and chapters — that would accompany the video on YouTube or other platforms.

## Input

```typescript
{
  script: ScriptResult;
  narrative: NarrativeResult;
  productionPlan: ProductionPlan;
  qualityReport: QualityReport;
}
```

## Output (PublishingResult)

```typescript
{
  titles: string[];              // 5 A/B test title variations
  description: string;           // Full description with chapters and CTA
  tags: string[];                // 15-20 SEO tags
  thumbnailDirections: string[]; // 3 thumbnail concepts
  chapters: Chapter[];           // Timestamped chapters
  suggestedPostingTime: string;
}
```

## How It Works

### Title Generation

Generates 5 title variations using different patterns:

| Pattern | Example |
|---------|---------|
| **How-to** | "How to [achieve X] in [timeframe]" |
| **Number list** | "[N] [Topic] Strategies That Actually Work" |
| **Question** | "Why [common belief] Is Wrong" |
| **Bold claim** | "The [X] Method That Changed Everything" |
| **Curiosity** | "What [famous person] Taught Me About [topic]" |

Each title is:
- < 60 characters
- Includes a power word (e.g., "Actually", "Changed", "Wrong", "Why")
- Includes the target keyword
- Grammatically correct in the target language

### Description Generation

First 2 lines = hook with keyword. Then:
- Timestamp chapters (from narrative beats)
- 3-5 relevant hashtags
- Resource links (placeholders)
- Call to action (subscribe, comment, next video)

### Tags

15–20 tags in categories:
- **Broad:** topic-level (`psychology`, `relationships`)
- **Specific:** niche (`moving on`, `emotional healing`)
- **Compound:** topic + niche (`psychology of moving on`)
- **Common misspellings:** if applicable (`psyhcology`, `relashionships`)
- **Format:** (`animation`, `educational video`)
- **Emotion:** (`inspirational`, `hopeful`)
- **Audience:** (`for broken hearts`, `self improvement`)

### Thumbnail Directions

3 high-contrast concepts:
1. **Emotional face** — close-up of expressive face with color grading
2. **Bold visual** — central metaphor image with clean background
3. **Typography** — 3-word max text overlay on gradient background

Each includes: composition description, text overlay, color palette, emotion target.

### Chapters

Auto-generated from narrative beats:
- Timestamp start
- Compelling title (keyword-optimized)
- Example: `0:00 — The Real Reason You Can't Let Go`

## Edge Cases

- If narrative has no acts/beats, chapters are generated from paragraph section types
- If the production plan has no keywords, tags are extracted from the topic itself
- Titles always target < 60 chars; if generation fails, topic-based fallback title is used
