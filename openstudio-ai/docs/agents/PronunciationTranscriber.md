# PronunciationTranscriber (Indonesian Phonetic Normalizer)

**File:** `src/agents/implementations/PronunciationTranscriber.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `pronunciation-transcriber` |
| **name** | Pronunciation Transcriber (Indonesian Phonetic Normalizer) |
| **version** | `1.0.0` |
| **description** | Converts foreign/English vocabulary to Indonesian phonetic spelling for perfect TTS pronunciation |
| **status** | Stable |

## Purpose

PronunciationTranscriber runs between ScriptAgent and TTSGenerator. It normalizes the script text so that English/foreign words are spelled phonetically in Indonesian. This is essential because edge-tts with Indonesian voices (like `id-ID-ArdiNeural`) will mispronounce English words using English phonetics. The transcriber rewrites them into Indonesian-friendly spelling so the TTS reads them correctly.

## Input (PronunciationInput)

```typescript
{
  script: {
    paragraphs: Array<{
      id: string;
      voice_text: string;
      estimated_duration?: number;
      purpose?: string;
      emotion?: string;
    }>;
    fullScript?: string;
    // ...
  };
  customOverrides?: Record<string, string>;  // User-provided specific mappings
}
```

## Output (PronunciationOutput)

```typescript
{
  normalizedScript: {
    paragraphs: NormalizedParagraph[];  // Each with original + normalized text + change log
    fullScript: string;                 // Concatenated normalized text
    fullOriginalScript: string;         // Original for comparison
  };
  changeLog: Array<{ word: string; count: number; action: string }>;
  metadata: {
    totalWordsProcessed: number;
    totalChanges: number;
    confidenceScore: number;
    skippedTerms: string[];
    // ...
  };
}
```

## How It Works

### 1. Preprocessing

- Strip pacing/emphasis directives: `[PACE]`, `[EMPHASIS]`, `[BEAT]`, `[VISUAL]`, `[JEDA]`
- Convert numeric operators: `+5` → `tambah 5`, `-3` → `kurang 3`

### 2. Tokenization

Split text into tokens: alphabetic sequences and non-alphabetic sequences preserved separately.

### 3. Word Normalization Pipeline

For each alphabetic token:

1. **Custom overrides** — check user-provided overrides first
2. **Dictionary lookup** — 200+ word dictionary mapping English → Indonesian phonetic spelling
   - `manager` → `manajer`
   - `psychology` → `psikologi`
   - `quality` → `kualitas`
   - `implementation` → `implementasi`
3. **Suffix rules** — if not in dictionary, apply phonetic rules:
   - `-tion` → `-si` (e.g., `action` → `aksi`)
   - `-sion` → `-si` (e.g., `session` → `sesi`)
   - `-ism` → `-isme` (e.g., `capitalism` → `kapitalisme`)
   - `-ic` → `-ik` (e.g., `logic` → `logik`)
4. **Consonant transformations:**
   - `ph` → `f` (e.g., `phone` → `fon`)
   - `th` → `t` (e.g., `theory` → `teori`)
   - `ch` → `k` (e.g., `character` → `karakter`)
5. **Internationally popular terms skipped:** software, hardware, email, internet, cloud, framework, etc. — these are already understood by Indonesian TTS

### 4. Change Logging

Every modification is logged with:
- Original word
- Normalized form
- Which rule triggered the change

### 5. Confidence Score

`confidenceScore = min(0.99, max(0.7, 1 - (changes / totalWords) * 0.3))`

Fewer changes → higher confidence (the script was already phonetic-friendly).

## The Dictionary

~200 entries covering:
- **Business/management:** manager, team, project, strategy, budget
- **Technology:** server, client, database, application, interface
- **Academic:** psychology, economy, theory, analysis, hypothesis
- **Suffix-based patterns:** -tion, -sion, -ism, -ic (applied generically)
- **Common Latin suffixes:** -or, -al, -us (e.g., virus → virus, bonus → bonus, status → status)

## Edge Cases

- Mixed case: preserves original casing pattern (all-lower, Title Case, ALL-CAPS)
- Words with punctuation: preserves surrounding punctuation
- Empty script input → returns fail
- Pacing directives embedded in text → stripped before normalization
- Internationally popular terms → left untouched (skipped during changes)
