# ProductionWorkflow

**File:** `src/workflow/ProductionWorkflow.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `production_pipeline` |
| **name** | Full Production Pipeline |
| **version** | `3.0.0` |
| **Status** | Stable |

## Purpose

ProductionWorkflow is the **glue** that defines the complete execution order of all agents. It configures which agents run, their input/output dependencies, and the directed graph (nodes + edges) that connects them.

It implements `IWorkflow` and is executed by `WorkflowEngine`.

## Pipeline Order

```
ExecutiveProducer
    ↓
ResearchAgent
    ↓
ScriptAgent
    ↓
PronunciationTranscriber    ← NEW (normalizes text before TTS)
    ↓
TTSGenerator                ← Generates voiceover + subtitles
    ↓
NarrativeEngine
    ↓
CreativeDirectorEngine
    ↓
VisualReasoningEngine
    ↓
StoryboardEngine
    ↓
AssetDirector
    ↓
VideoComposer
    ↓
RenderingEngine             ← (Python) Renders final video
    ↓
QualityControlEngine
    ↓
PublishingEngine
```

**14 nodes total**, 13 edges.

## Key Flow Details

### Input Passing (via context data)

Each node reads from `ctx.getData()` to get predecessor output:

| Node | Reads From |
|------|-----------|
| ResearchAgent | (static config — topic, keywords) |
| ScriptAgent | `agent_research-agent_output` |
| PronunciationTranscriber | `agent_script-agent_output` |
| TTSGenerator | `agent_pronunciation-transcriber_output` (extracts `normalizedScript.fullScript`) |
| NarrativeEngine | `agent_pronunciation-transcriber_output` (uses `normalizedScript`) |
| CreativeDirectorEngine | `agent_narrative-engine_output` |
| VisualReasoningEngine | `agent_creative-director-engine_output` + `agent_pronunciation-transcriber_output` |
| StoryboardEngine | `agent_visual-reasoning-engine_output` |
| AssetDirector | `agent_storyboard-engine_output` |
| VideoComposer | `agent_storyboard-engine_output`, `agent_asset-director_output`, `agent_tts-generator_output` |
| RenderingEngine | `agent_tts-generator_output` (voicePath) |
| QualityControlEngine | `agent_rendering-engine_output` |
| PublishingEngine | `agent_rendering-engine_output`, `agent_quality-control-engine_output` |

### Output Storage Pattern

Each node uses `storeOutput(agentId)` which calls `ctx.setData('agent_{id}_output', result)`.

### Notable Wiring

- **PronunciationTranscriber** normalizes the script, then BOTH TTSGenerator AND NarrativeEngine consume it — the narrative uses the normalized text directly
- **TTSGenerator** runs in parallel with the narrative chain (pronunciation → narrative → ... runs concurrently with pronunciation → TTS)
- **VideoComposer** consumes both the storyboard AND the TTS output (voiceover paths)
- **RenderingEngine** receives file paths (timeline JSON, voice WAV) rather than inline data

## Edge Cases

- If TTSGenerator fails, `voicePath` may be empty — composer and renderer must handle missing audio
- If any node fails, downstream nodes receive `null` or `undefined` — they should handle gracefully
- The `effectiveDuration` value is set by ExecutiveProducer's output handler, falling back to `config.duration || 300`
- Output directory defaults to `path.resolve('output')`
