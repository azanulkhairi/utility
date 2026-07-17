# OllamaClient

**File:** `src/infrastructure/llm/OllamaClient.ts`

## Identity

| Field | Value |
|-------|-------|
| **Implements** | `ILLMClient` |
| **Default Model** | `qwen3:14b` |
| **Endpoint** | `http://127.0.0.1:11434/api/chat` |
| **Status** | Stable — primary LLM provider |

## Purpose

OllamaClient communicates with a local Ollama instance running on `localhost:11434`. It's the **primary LLM provider** in the pipeline's fallback chain (tried first before Groq or templates).

## How It Works

1. Constructs HTTP POST request to `{baseUrl}/api/chat`
2. Sends JSON body with model, messages, temperature, max_tokens, stream=false
3. Uses Node.js `http` module with keepAlive agent (IPv4-only)
4. Parses response: `parsed.message.content`
5. Returns `{ content, model, totalDuration }`

### Request Body

```json
{
  "model": "qwen3:14b",
  "messages": [
    { "role": "system", "content": "..." },
    { "role": "user", "content": "..." }
  ],
  "stream": false,
  "temperature": 0.7,
  "max_tokens": 8192,
  "format": "json"  // only if requested
}
```

### Default Values

| Parameter | Default |
|-----------|---------|
| `baseUrl` | `http://127.0.0.1:11434` |
| `model` | `qwen3:14b` |
| `temperature` | `0.7` |
| `maxTokens` | `8192` |
| `timeout` | `600000` (10 minutes) |

## Error Handling

- Connection errors → `reject("Ollama request failed: {message}")`
- Timeout (600s) → `reject("Ollama request timed out after 600s")`
- Parse errors → `reject("Failed to parse Ollama response: {e}")`

## Edge Cases

- **Ollama not running:** Connection refused → error falls through to Groq fallback
- **Model not pulled:** Ollama returns error → falls through to Groq
- **Slow generation:** Timeout at 600s prevents hanging forever
- **JSON mode:** The `format: 'json'` field is passed directly to Ollama's API
