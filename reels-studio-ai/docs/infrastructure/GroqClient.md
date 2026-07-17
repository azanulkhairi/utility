# GroqClient

**File:** `src/infrastructure/llm/GroqClient.ts`

## Identity

| Field | Value |
|-------|-------|
| **Implements** | `ILLMClient` |
| **Default Model** | `llama-3.3-70b-versatile` |
| **Endpoint** | `https://api.groq.com/openai/v1/chat/completions` |
| **Status** | Stable — fallback LLM provider |

## Purpose

GroqClient provides cloud-based LLM inference via Groq's API. It's the **first fallback** in the pipeline — used when Ollama is offline, overloaded, or produces low-quality output. It requires a `GROQ_API_KEY` environment variable or constructor argument.

## How It Works

1. Check if API key is available (`isAvailable` getter)
2. Construct HTTPS POST to `https://api.groq.com/openai/v1/chat/completions`
3. Sends JSON body with model, messages, temperature, max_tokens
4. Uses OpenAI-compatible chat completions API
5. Parses response: `parsed.choices[0].message.content`
6. Returns `{ content, model, totalDuration }`

### Request Body

```json
{
  "model": "llama-3.3-70b-versatile",
  "messages": [
    { "role": "system", "content": "..." },
    { "role": "user", "content": "..." }
  ],
  "temperature": 0.7,
  "max_tokens": 8192,
  "stream": false
}
```

Note: Groq API does NOT support `format: 'json'` — this parameter is omitted when using Groq.

### Default Values

| Parameter | Default |
|-----------|---------|
| `baseUrl` | `https://api.groq.com/openai/v1` |
| `apiKey` | `process.env.GROQ_API_KEY` |
| `model` | `llama-3.3-70b-versatile` |
| `temperature` | `0.7` |
| `maxTokens` | `8192` |
| `timeout` | `120000` (2 minutes) |

### Model History

| Date | Model | Reason |
|------|-------|--------|
| Initial | `llama3-70b-8192` | Original choice |
| Updated | `llama-3.3-70b-versatile` | `llama3-70b-8192` was deprecated by Groq |

## Error Handling

- **No API key:** `"GROQ_API_KEY tidak tersedia"` — thrown immediately, no network call
- **Connection errors:** `"Groq request gagal: {message}"`
- **Timeout (120s):** `"Groq request timeout setelah 120s"`
- **Parse errors:** `"Gagal parse respon Groq: {e}"`

## Integration

GroqClient is instantiated in `ResearchAgent` and `ScriptAgent`:

```typescript
private groqClient = new GroqClient();
```

Then used in the fallback chain:
```typescript
if (ollama fails && groqClient.isAvailable) {
  try { result = await groqClient.complete(request); }
  catch (e) { // fall through to template }
}
```

## Edge Cases

- **Rate limiting:** Groq's free tier has rate limits — requests may fail with 429
- **No API key configured:** `isAvailable` returns `false`, Groq is silently skipped
- **Model deprecated:** If Groq deprecates the model, an error surfaces at request time
