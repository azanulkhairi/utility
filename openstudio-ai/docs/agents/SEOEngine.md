# SEOEngine

**File:** `src/agents/implementations/SEOEngine.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `seo-engine` |
| **name** | SEO Engine |
| **version** | `1.0.0` |
| **description** | Analyzes content for SEO optimization: CTR, keywords, titles, hooks, thumbnail strategy |
| **status** | Stable |

## Purpose

SEOEngine analyzes the generated storyboard and script metadata to produce SEO-optimized titles, keyword analysis, CTR prediction, hook suggestions, and thumbnail strategy. It runs after the storyboard is complete but before publishing.

## Input (SEOInput)

```typescript
{
  storyboard: StoryboardOutput;  // Required, with scenes and projectTitle
  scriptPath?: string;           // Optional path to full script text
  topic: string;                 // Video topic
  contentType?: string;          // educational, documentary, etc.
  targetAudience?: string;       // general, beginner, expert, etc.
}
```

## Output (SEOOutput)

```typescript
{
  ctrScore: number;                      // 0-0.99 predicted CTR
  keywordDensity: Record<string, number>; // Keyword → frequency ratio
  topKeywords: string[];                 // Top 10 keywords
  suggestedTitle: string;                // Best title
  titleOptions: TitleSuggestion[];       // 6 title variations with scores
  suggestedHook: string;                 // Generated hook sentence
  suggestedThumbnail: string;            // Thumbnail composition description
  seoRecommendations: string[];          // Actionable tips
}
```

## How It Works

### Keyword Extraction

1. Extract words from topic (remove punctuation, filter > 2 chars)
2. Add domain-specific keywords from a built-in map (e.g., "quantum" → "quantum computing", "qubits")
3. Remove common stopwords

### Title Generation

6 title patterns with heuristic CTR scoring:

| Pattern | Base Score | Reasoning |
|---------|-----------|-----------|
| `{topic}: A Complete Guide` | 0.92 | Signals comprehensive value |
| `{topic} Explained Simply` | 0.88 | Promises clarity |
| `What Is {topic}?` | 0.85 | Question = search intent |
| `{topic} — Beginner to Advanced` | 0.82 | Broad audience |
| `{topic} in {year}` | 0.78 | Year = timeliness |
| `{topic} — Everything You Need to Know` | 0.80 | Comprehensive promise |

### CTR Prediction

Formula-based (not ML):
- Starts at 0.5
- +0.15 if title length 30–60 chars
- +0.10 if title has power words ("complete", "ultimate", "best")
- +0.05 if title has colon
- +0.08 if title has question mark
- +0.10 if keyword appears in title
- +0.05 if title has numbers
- Clamped to [0, 0.99]

### Hook Generation

Template-based:
```
Ever wondered how {topic} actually works? In this video...
```

### Thumbnail Suggestion

Describes a split composition:
- Left: shot of main subject with emotion expression
- Right: bold text overlay with title
- Gradient background in blue/purple tones

### Recommendations

Generated when:
- CTR < 0.7 → suggest shorter, keyword-rich title
- Keywords < 5 → add more keywords
- Always suggests: target keywords, timestamps, end screen elements

## Edge Cases

- If `scriptPath` doesn't exist, falls back to `storyboard.projectTitle` as script text
- If no scenes match "Core"/"Content", uses scenes[1] then scenes[0]
- Topic keyword map is limited to predefined entries (quantum, ai, programming, marketing, science)
