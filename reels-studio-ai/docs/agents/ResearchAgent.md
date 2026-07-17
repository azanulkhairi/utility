# ResearchAgent

**File:** `src/agents/implementations/ResearchAgent.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `research-agent` |
| **name** | Research Agent |
| **version** | `1.0.0` |
| **description** | Gathers and structures research for video content |
| **status** | Stable |

## Purpose

ResearchAgent is the second agent in the pipeline. It receives a topic from the Executive Producer and produces structured research that the ScriptAgent uses to write the video script. It combines:

1. **Wikipedia content** — fetches relevant Wikipedia articles
2. **LLM-driven research** — uses GenAI to produce structured research
3. **Template fallback** — hardcoded research when LLMs fail

## Input

```typescript
{
  topic: string;
  keywords?: string[];
  targetAudience?: string;
  contentType?: string;
}
```

## Output (ResearchResult)

```typescript
{
  topic: string;
  summary: string;
  keyPoints: KeyPoint[];
  sourceUrls: string[];
  suggestedStructure?: string;
}
```

## How It Works

### Phase 1: Wikipedia Search

The agent searches Wikipedia using multiple strategies:

1. **Direct query** — `topic psychology` (e.g., `"move on psychology"`)
2. **Topic-only fallback** — if direct query returns nothing, search topic alone
3. **Stopword-filtered** — for Indonesian (id), applies a stopword list to remove common words and searches remaining terms
4. **Keyword extraction** — extracts meaningful keywords (words > 3 chars, non-numeric), tries each

Wikipedia content is **supplementary** — the LLM is told to prioritize the topic, using Wikipedia as extra context.

### Relevance Check

After collecting Wikipedia results, the agent checks topic relevance:

- Extracts keywords from the topic (words ≥ 4 chars, no punctuation)
- Requires ≥ 60% keyword overlap between topic and Wikipedia content
- If relevance < 60%, Wikipedia content is discarded
- This prevents irrelevant Wikipedia articles from polluting the research

### Phase 2: LLM Research Generation

Three-tier fallback:

1. **Ollama** (local, qwen3:14b) — primary
2. **Groq** (cloud, llama-3.3-70b-versatile) — fallback 1
3. **Template** — last resort

The LLM prompt asks for:
- Core concept paragraph
- Why it matters now
- One counterintuitive insight
- 3–5 supporting pillars (each with: provocative subtitle, data point, real-world example, emotional hook, visual metaphor)
- Target audience angle
- SEO keywords (10–15)
- Suggested duration with rationale

### Phase 3: Template Fallback

If both LLMs fail, the agent uses a hardcoded template that generates generic research based on the content type. Templates exist for:
- `educational` — structured key points, example-driven
- `inspiring` — theme- and story-based
- `documentary` — historical, cultural, explanatory

## Key Fixes Applied

- **Wikipedia query strategies** — added multiple fallback search variants for low-recall topics
- **Stopword filtering** — Indonesian stopwords removed before Wikipedia search
- **Topic relevance filter** — ≥ 60% keyword overlap check prevents pollution
- **LLM prompt priority** — prompt explicitly says "Wikipedia is just for context, focus on the topic"
- **Groq integration** — Groq API as fallback with better models (llama-3.3-70b-versatile)
- **isBookTopic() fix** — removed generic "author"/"penulis" triggers that falsely classified psychology topics as book topics
