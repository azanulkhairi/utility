# NarrativeEngine

**File:** `src/agents/implementations/NarrativeEngine.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `narrative-engine` |
| **name** | Narrative Engine |
| **version** | `1.0.0` |
| **description** | Designs narrative architecture and emotional arc |
| **status** | Stable |

## Purpose

NarrativeEngine takes the script paragraphs and designs a narrative structure: acts, scenes, emotional arcs, and pacing. It determines **what happens when** in the video.

## Input

```typescript
{
  paragraphs: Paragraph[];
  script: ScriptResult;
  productionPlan: ProductionPlan;
}
```

## Output (NarrativeResult)

```typescript
{
  acts: Act[];
  emotionalArc: EmotionalBeat[];
  pacingGraph: PacingPoint[];
  structureType: string;
}
```

An `Act` contains:
- `name` — act label (Act I, II, III)
- `scenes` — `Scene[]` with time ranges, purposes, emotional targets
- `purpose` — overall act function

## How It Works

### Structure Selection

The engine selects from two main structures:

**1. Educational Flow**
- Hook → Problem → Concept → Example → Application → Summary → CTA
- Used for: educational, tutorial, how-to content

**2. Hero's Journey**
- Hook → Call → Struggle → Revelation → Transformation → Return → CTA
- Used for: inspirational, storytelling content

### Three-Act Breakdown

Regardless of structure, output is organized into three acts:

| Act | Purpose | Duration Share |
|-----|---------|----------------|
| **Act I** | Setup (hook, problem, context) | ~20% |
| **Act II** | Confrontation (deep dive, examples, tension) | ~60% |
| **Act III** | Resolution (synthesis, call to action) | ~20% |

### Emotional Arc

For each act, the engine assigns emotional beats:
- **Act I:** curiosity → intrigue (rising)
- **Act II:** hope → tension → revelation (peak)
- **Act III:** inspiration → empowerment (resolution)

### Scene Mapping

Each paragraph is mapped to a scene. The engine:
1. Groups consecutive paragraphs with the same emotional beat
2. Assigns time ranges
3. Labels each scene with a purpose
4. Creates the emotional curve as time-stamped tuples

### Pacing Graph

Per-second pacing derived from the emotional arc + paragraph pace:
- Emotional peaks → slower pacing (let it breathe)
- Explanatory → medium pacing
- Transitions → faster pacing

## Edge Cases

- If output has < 3 paragraphs, distributes them across 3 acts anyway
- Minimum paragraph count for a scene: 1 (every paragraph gets its own scene if needed)
- If the engine fails, returns a flat structure with all paragraphs in a single act
