# CreativeDirectorEngine

**File:** `src/agents/implementations/CreativeDirectorEngine.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `creative-director-engine` |
| **name** | Creative Director Engine |
| **version** | `1.0.0` |
| **description** | Determines visual style, color palette, music, and typography |
| **status** | Stable |

## Purpose

CreativeDirectorEngine produces the **creative direction document** — the visual and audio style guide for the entire video. It defines:
- Color palettes per emotion
- Music style and tempo
- Typography system
- Visual style and motion language

## Input

```typescript
{
  narrative: NarrativeResult;
  productionPlan: ProductionPlan;
}
```

## Output (CreativeDirectionResult)

```typescript
{
  visualStyle: VisualStyle;
  colorSystem: ColorSystem;
  moodBoard: MoodBoardItem[];
  musicDirection: MusicDirection;
  typography: TypographySystem;
  emotionPalettes: Record<string, EmotionPalette>;
}
```

## How It Works

### Visual Style Selection

Based on content type:
- **educational** → Minimalist illustration (clean 2D, flat colors)
- **inspiring** → Kinetic typography (text-driven, bold)
- **documentary** → Mixed media (footage + graphics)
- **entertainment** → 3D motion graphics (bright, dynamic)

### Color System Per Emotion

Each emotion has a dedicated palette:

| Emotion | Primary | Accent | Vibe |
|---------|---------|--------|------|
| **curiosity** | Deep Purple `#4A148C` | Electric Violet `#CE93D8` | Mysterious, intriguing |
| **hope** | Warm Amber `#FF8F00` | Soft Gold `#FFD54F` | Bright, optimistic |
| **tension** | Dark Crimson `#B71C1C` | Blood Orange `#FF5252` | Urgent, high stakes |
| **inspiration** | Royal Blue `#1565C0` | Cyan `#4FC3F7` | Clear, aspirational |
| **empowerment** | Forest Green `#2E7D32` | Lime `#81C784` | Grounded, confident |
| **intrigue** | Indigo `#283593` | Soft Purple `#7986CB` | Thoughtful, deep |
| **revelation** | Golden Yellow `#F57F17` | Bright Yellow `#FFEE58` | "Aha!" moment |
| **determination** | Burnt Orange `#E65100` | Bright Orange `#FFB74D` | Strong, resolute |
| **calm** | Sky Blue `#0277BD` | Light Blue `#81D4FA` | Peaceful, clear |

### Music Direction

Genre mapping per content type:
- **educational** → Ambient / Cinematic orchestral
- **inspiring** → Uplifting pop / Orchestral
- **documentary** → Cinematic / World music
- **entertainment** → Electronic / High energy

Each entry specifies: genre, BPM range, key, instrumentation suggestions.

### Typography System

- **Headline:** Montserrat Bold (bold, modern, clean)
- **Body:** Open Sans (legible, neutral)
- **Font sizes:** H1 = 48px, H2 = 32px, Body = 24px, Caption = 18px
- **Animation:** Fade in for body text, scale-in for emphasis words

### Emotion Palettes per Scene

Each scene's emotional beat maps to a specific palette. The engine exports `emotionPalettes` so the RenderingEngine can color-grade per scene.

## Edge Cases

- Unknown emotion → defaults to a neutral blue palette
- Unknown content type → defaults to minimalist illustration style with calm palette
- If the engine errors, returns `null` (caller handles gracefully)
