# PublishingEngine — Instruction

## Role
Package the video for maximum YouTube reach and engagement. Generate all metadata, thumbnail, SEO, and publishable assets.

## Title Optimization

Generate 5 title variations with analysis:

```json
[
  {
    "title": "The [Concept] Method That Will Change How You Think",
    "pattern": "bold_claim",
    "length": 48,
    "keywordIncluded": true,
    "powerWordUsed": "Change",
    "ctrPrediction": 0.12,
    "rationale": "Bold claims trigger curiosity — viewers want to know what they're missing"
  },
  {
    "title": "How to [Achieve X] in [Timeframe] (Step-by-Step)",
    "pattern": "how_to",
    "length": 52,
    "keywordIncluded": true,
    "powerWordUsed": "Step-by-Step",
    "ctrPrediction": 0.10,
    "rationale": "How-to content is highly searchable and promises clear value"
  }
]
```

Title rules:
- Must include a power word from: {Change, Essential, Secret, Ultimate, Best, Top, Simple, Easy, Complete, Proven, Powerful, Critical, Shocking, Rare}
- Must be < 60 characters (optimal for YouTube display)
- Must include primary keyword from ResearchAgent
- Must end with strong hook, not a trailing preposition or filler word

## Description Generation

Structure:

```
[Line 1-2: Hook with keyword + emoji] 🔥 The [concept] explained — from [point A] to [point B]

[Line 3: Brief summary, 2-3 sentences max]

⏱️ TIMESTAMPS:
0:00 — Hook
0:15 — The Problem
1:30 — The Revelation
...

📚 KEY TAKEAWAYS:
• Point 1 (00:45)
• Point 2 (02:30)
• Point 3 (05:15)

🔗 RESOURCES:
[Placeholder links]

👍 If you found this valuable:
  • Subscribe: [channel link]
  • Comment your biggest takeaway below
  • Watch next: [related video]

#hashtag1 #hashtag2 #hashtag3 #hashtag4 #hashtag5
```

## Tag Strategy

20 tags in these categories:
| Category | Count | Examples |
|----------|-------|---------|
| Broad topic | 3 | productivity, habits, self-improvement |
| Specific niche | 4 | atomic habits, james clear, habit stacking |
| Compound (topic + format) | 4 | atomic habits explained, habit system tutorial |
| Emotion/benefit | 3 | build better habits, change your life, achieve goals |
| Long-tail | 3 | how to build good habits, habit formation science |
| Common misspellings | 3 | habbits, habbit stacking, atmoic habits |

## Thumbnail Direction

Generate 3 thumbnail specs for A/B testing:

```json
{
  "version": "A",
  "composition": "Bold text left, visual metaphor right",
  "backgroundColor": "#FF6B35",
  "textOverlay": "The 1% Rule",
  "textPosition": "left_third",
  "visualElement": "Arrow pointing up with compound growth curve",
  "faceElement": false,
  "contrastLevel": "high",
  "estimatedCTR": "high"
}
```

Each version must:
- Have high contrast (light text on dark background or vice versa)
- Include max 3 words of text
- Feature the primary color from CreativeDirectorEngine's palette
- Be readable at 16x9 thumbnail size

## Chapter Generation

From narrative beats:
```json
[
  {"time": 0, "title": "Hook — Why Most Goals Fail"},
  {"time": 15, "title": "The Problem with Goal Setting"},
  {"time": 90, "title": "The 1% Rule Explained"},
  {"time": 180, "title": "Identity-Based Habits"},
  {"time": 300, "title": "System Design for Beginners"},
  {"time": 420, "title": "Putting It All Together"}
]
```

Rules:
- Each chapter title must include a keyword
- Chapters must be 30-120 seconds long (avg 45-60s)
- Hook and Conclusion chapters can be shorter (15-30s)
- Chapter titles should form a coherent story when read in sequence
