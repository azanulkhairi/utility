# ThumbnailEngine

**File:** `src/agents/implementations/ThumbnailEngine.ts`

## Identity

| Field | Value |
|-------|-------|
| **id** | `thumbnail-engine` |
| **name** | Thumbnail Engine |
| **version** | `1.0.0` |
| **description** | Generates JSON specification for thumbnail layout — no image rendering |
| **status** | Stable |

## Purpose

ThumbnailEngine produces a **JSON blueprint** for the video thumbnail. It does NOT render images — it outputs a structured layout specification that could be used by a rendering tool or a human designer. It determines:

- Background color + gradient
- Element positions (text, shapes, gradients)
- Color scheme based on the video's emotional tone
- Typography (font, size, weight, color, shadow)

## Input (ThumbnailInput)

```typescript
{
  seoAnalysis: {
    suggestedThumbnail: string;  // Text description from SEO engine
    suggestedTitle: string;      // Best title
  };
  storyboard: any;               // Storyboard with scenes/shots
  assetPlan: any;                // Asset plan with type distribution
}
```

## Output (ThumbnailLayout)

```typescript
{
  width: 1280;
  height: 720;
  backgroundColor: string;
  backgroundGradient: { startColor, endColor, direction };
  elements: ThumbnailElement[];  // text, image, shape, gradient
  composition: string;           // Description of layout strategy
  colorScheme: { primary, secondary, accent, text };
  visualFocus: string;           // Where the eye should go
}
```

## How It Works

### Layout Structure

The thumbnail is a **left-heavy text + right visual area** composition:
- Dark background (`#0F0F23`) with diagonal gradient toward the emotion color
- Left side: emotion tag label, accent bar, title text (max 3 lines, 56px bold)
- Right side: large circular accent shape (semi-transparent) + PLAY button
- All elements positioned absolutely with z-index layering

### Emotion Color Mapping

| Emotion | Primary Color |
|---------|--------------|
| satisfaction | `#4A90D9` (blue) |
| curiosity | `#7B68EE` (medium slate blue) |
| excitement | `#E74C3C` (red) |
| inspiration | `#2ECC71` (green) |
| urgency | `#E67E22` (orange) |
| calm | `#1ABC9C` (teal) |
| surprise | `#9B59B6` (purple) |
| default | `#4A90D9` (blue) |

### Element Specification

Each element has:
- `type`: gradient, shape (rectangle/circle), or text
- `position`: `{ x, y, width, height }` in pixels (1280×720 canvas)
- `zIndex`: layering order
- `properties`: type-specific — shapeType, fillColor, opacity, borderRadius, or fontFamily, fontSize, fontWeight, color, textAlign, textShadow

### Emotion Tag

A small uppercase label at top-left (e.g., "CURIOSITY") with matching color and letter-spacing, above a 40×4px accent bar.

### Title Text

- 56px Inter Bold
- White with `0 4px 12px rgba(0,0,0,0.5)` text shadow
- Max 3 lines
- Truncated to 57 chars with ellipsis if too long

### PLAY Button

Bottom-right, white text on emotion-colored rounded pill background.

## Output

Saves to `{outputDir}/{correlationId}/thumbnail_spec.json`

## Edge Cases

- No `assetPlan` → uses default asset type distribution
- No emotion in shot → defaults to `curiosity`
- Title > 60 chars → truncated to 57 + "..."
- If no scenes found, builds layout with just title and background gradient
