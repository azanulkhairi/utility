# ILLMClient Interface

**File:** `src/infrastructure/llm/ILLMClient.ts`

## Identity

| Field | Value |
|-------|-------|
| **Type** | TypeScript interface + type definitions |
| **Purpose** | Abstract interface for any LLM provider |
| **Status** | Stable |

## Purpose

`ILLMClient` is the **abstraction layer** for LLM calls. Both `OllamaClient` and `GroqClient` implement this interface. Agents that need LLM access (ResearchAgent, ScriptAgent) depend on this interface, allowing runtime provider switching.

## Types

### LLMMessage

```typescript
{
  role: 'system' | 'user' | 'assistant';
  content: string;
}
```

Standard chat message format matching OpenAI/Ollama conventions.

### LLMRequest

```typescript
{
  model?: string;          // Optional — each client has a default
  messages: LLMMessage[];  // Conversation history
  temperature?: number;    // Default 0.7
  maxTokens?: number;      // Default 8192
  format?: 'json';         // Request JSON mode (Ollama only)
}
```

The `model` field is **optional** — each client provides a default model. The `format: 'json'` option is passed only to Ollama (Groq doesn't support it via API).

### LLMResponse

```typescript
{
  content: string;         // Generated text
  model: string;           // Model that generated it
  totalDuration: number;   // Wall-clock time in ms
}
```

## Implementation Requirements

Any `ILLMClient` must implement:
```typescript
complete(req: LLMRequest): Promise<LLMResponse>
```

## Usage in Pipeline

- **ResearchAgent** tries Ollama → Groq → Template
- **ScriptAgent** tries Ollama → Groq → Template
- Both create an `ILLMClient` instance at construction time based on available config
- The `model` field in `LLMRequest` is **not passed** by callers — clients use their own default models
