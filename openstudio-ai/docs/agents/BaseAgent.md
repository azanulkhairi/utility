# BaseAgent

**File:** `src/agents/base/BaseAgent.ts`

## Identity

| Field | Value |
|-------|-------|
| **Type** | Abstract base class |
| **Implements** | `IAgent` |
| **Status** | Stable |

## Purpose

`BaseAgent` is the **abstract base class** for all agents. It provides:
- Lifecycle management (`initialize`, `execute`, `shutdown`)
- Status tracking (`idle` → `ready` → `busy` → `error`/`shutdown`)
- Event publishing via `context.eventBus`
- Built-in **self-critique** system (`selfCritique`)
- Message routing (`handleMessage`)

All agents in `src/agents/implementations/` extend `BaseAgent`.

## Abstract Members (Each Agent Must Implement)

```typescript
abstract readonly id: string;
abstract readonly name: string;
abstract readonly version: string;
abstract readonly description: string;
abstract readonly capabilities: string[];

abstract execute(input: JSON, correlationId: string): Promise<Result<JSON>>;
abstract onMessage(message: IAgentMessage): Promise<Result<JSON>>;
```

## Lifecycle

```
[idle] → initialize() → [ready] → execute() → [busy] → done → [ready]
                                   execute() → error  → [error]
         shutdown() → [shutdown]
```

## Self-Critique System

After executing, an agent can call `selfCritique(output)` which runs these checks:

| Check | What It Tests | Pass Condition |
|-------|--------------|----------------|
| **word_count** | Output has 50–5000 words | `wc > 50 && wc < 5000` |
| **section_variety** | Output has ≥ 2 unique section types | `uniquePurposes.size >= 2` |
| **emotion_metadata** | Output has emotion metadata field | `hasEmotion === true` |
| **shot_diversity** | Scene array has ≥ 3 total shots | `shotCount >= 3` |
| **repetition** | No repeated sentence openings | First 4 words of each sentence, no pattern > 2× |
| **basic_structure** | Fallback if no other checks triggered | Always passes at 0.8 |

## Event Publishing

`publishEvent(eventName, correlationId, metadata)` — fires events on the context's event bus. Used for cross-agent communication and logging.

## Message Handling

```typescript
handleMessage(message):
  type 'task.assign' → execute(message.payload)
  default → onMessage(message)  // Agent-specific handling
```
