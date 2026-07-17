# TTSGenerator

**File:** `src/agents/implementations/TTSGenerator.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `tts-generator` |
| **name** | TTS Generator |
| **version** | `1.0.0` |
| **description** | Generates voiceover WAV and subtitle SRT using edge-tts |
| **status** | Stable |

## Purpose

TTSGenerator converts the normalized script text into an **audio voiceover** (WAV, 44100 Hz, mono) and **synchronized subtitles** (SRT format). It uses Microsoft's `edge-tts` (Edge TTS) CLI tool as the speech engine.

## Input (TTSGeneratorInput)

```typescript
{
  text: string;           // Full script text to narrate
  voice?: string;         // Edge TTS voice name (default: per language)
  rate?: string;          // Speaking rate: "+0%", "-10%", "+20%", etc.
  language?: string;      // Language code: "id", "en", "ms"
}
```

## Output (TTSGeneratorOutput)

```typescript
{
  voicePath: string;       // Path to WAV file
  subtitlePath: string;    // Path to SRT subtitle file
  duration: number;        // Total duration in seconds
  processingTimeMs: number; // Wall-clock processing time
}
```

## How It Works

### Voice Selection

```
id → id-ID-ArdiNeural (Indonesian male)
ms → ms-MY-OsmanNeural (Malaysian male)
en → en-US-AndrewMultilingualNeural (English US male)
```

If language is not in the map, defaults to `id-ID-ArdiNeural`.

### Execution Flow

1. Write all script text to a temp `_tts_input.txt` file
2. Call `edge-tts` with the input file, voice, and rate
3. `edge-tts` outputs raw MP3 + SRT subtitles
4. Verify both files were generated (fail if either missing)
5. Convert MP3 → WAV using `ffmpeg`:
   - Codec: PCM signed 16-bit little-endian
   - Sample rate: 44100 Hz
   - Channels: 1 (mono)
6. Delete the raw MP3
7. Parse SRT to extract total duration (last subtitle end time)
8. Clean up the temp text file
9. Return paths and duration

### Subtitle Duration Parsing

Reads the SRT file and extracts the **last end timestamp**:
- Pattern: `HH:MM:SS,mmm -->` or `HH:MM:SS.mmm -->`
- Converts all end timestamps to seconds, takes the maximum

## Edge Cases

- **Empty text:** Returns `Result.fail` immediately
- **edge-tts failure:** `execSync` timeout at 600s (10 minutes), throws error
- **MP3 conversion failure:** raw MP3 may exist but WAV not generated → fail
- **Already exists:** SRT file missing → fail (speech succeeded but timing data lost)
- **ffmpeg timeout:** 120s for audio conversion

## Dependencies

- **edge-tts** — Python CLI tool (`pip install edge-tts`)
- **ffmpeg** — must be available in PATH
