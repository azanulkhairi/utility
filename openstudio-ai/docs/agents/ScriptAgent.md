# ScriptAgent

**File:** `src/agents/implementations/ScriptAgent.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `script-agent` |
| **name** | Script Agent |
| **version** | `1.0.0` |
| **description** | Writes the full video script from research data |
| **status** | Stable |

## Purpose

ScriptAgent takes structured research and produces a complete video script with hook, body sections, outro, and CTA. It generates paragraphs that are mapped to scenes downstream.

## Input

```typescript
{
  research: ResearchResult;
  productionPlan: ProductionPlan;
  targetDuration: number;
  language: string;
}
```

## Output (ScriptResult)

```typescript
{
  paragraphs: Paragraph[];
  wordCount: number;
  estimatedDuration: number;
  sections: ScriptSection[];
  emotionalCurve: EmotionalArc[];
}
```

A `Paragraph` contains:
- `id` — unique identifier
- `text` — the narration text
- `sectionType` — hook, intro, body, outro, cta
- `timing` — `{ startTime: number, duration: number }`
- `emotionalBeat` — the emotional target for this paragraph
- `pace` — fast, medium, slow
- `wordsPerSecond` — speaking rate

## How It Works

### Phase 1: LLM Script Generation

Three-tier fallback (same as ResearchAgent):
1. **Ollama** (qwen3:14b)
2. **Groq** (llama-3.3-70b-versatile)
3. **Template**

The LLM prompt instructs the model to write a script that follows an emotional architecture:
- **Start:** curiosity / intrigue
- **Early:** hope / aspiration
- **Middle:** challenge / tension / revelation
- **Late:** inspiration / determination
- **End:** empowerment / call to action

### Phase 2: Paragraph Splitting

The raw LLM script is split into paragraphs by:
1. Splitting on double newlines
2. Removing empty lines
3. Classifying each paragraph's section type based on content analysis (keyword matching)
4. Assigning emotional beats based on section type
5. Calculating word counts and timing

### Phase 3: Template Fallback

If LLM fails, a template generates generic sections:
- Hook (curiosity gap)
- Intro
- Body × 1–5 paragraphs
- Outro
- CTA

Each template paragraph is classified and timed.

### Phase 4: Paragraph Timing

Each paragraph gets:
- `startTime` — cumulative from previous paragraphs
- `duration` — based on word count and WPM for the language
- `pace` — derived from section type (hook = fast, body = medium, outro = slow, cta = medium)

### Pacing Markers (LLM Only)

The LLM can embed pacing hints in the script:
- `[PACE: fast]` — rapid-fire points
- `[PACE: slow]` — let it breathe
- `[BEAT]` — pause 1–2 seconds
- `[EMPHASIS]` — key line for bold typography

These markers are parsed and applied to the paragraph timing.

## Key Fixes Applied

- **isBookTopic() fixed** — removed false positives for psychology topics by tightening keyword checks
- **MaxTokens increased** — from 4096 → 8192 to allow longer script generation
- **Template dedup removed** — aggressive `lexicalSimilarity` dedup filter was discarding all paragraphs after the hook; removed
- **Paragraph duration caps** — body paragraphs: 14–50s (was 8–22s), dynamic based on word count
- **Language WPM table** — Indonesian: 130 wpm, English: 150 wpm
