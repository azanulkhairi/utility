# RenderingEngine (Python)

**File:** `src/render_engine.py`

## Identity

| Field | Value |
|-------|-------|
| **id** | `rendering-engine` |
| **name** | Rendering Engine |
| **version** | `1.0.0` |
| **description** | Renders the final video with synthetic clips, transitions, and audio |
| **status** | Stable |

## Purpose

RenderingEngine is the **Python-based video renderer** that uses MoviePy to generate synthetic video clips and composite them into the final output. It handles:

1. **Footage clips** — scene compositions with emoji/shapes as visual elements
2. **Motion graphics** — kinetic typography, animated text, progress bars
3. **Diagrams** — tree/flow/cycle diagrams with animated connections
4. **Stop motion** — themed frame sequences
5. **AI video** — abstract evolving visuals (noise → structure)
6. **Transitions** — fades, slides, wipes, zooms between clips
7. **Typography** — animated text overlays with various effects
8. **Audio mixing** — voiceover + background music composite
9. **Watermark** — subtle branding overlay

## Input

Receives a **storyboard JSON file** via CLI argument:
```bash
python render_engine.py --storyboard path/to/storyboard.json
```

The storyboard JSON contains scenes, each with shots, their asset plans, and timing.

## Output

- Rendered MP4 video file at specified output path
- Resolution: 1920×1080 (Full HD)
- FPS: 30
- Audio: AAC, 44100 Hz, mono (voiceover), stereo (final mix)

## How It Works

### Clip Generation Functions

#### `make_footage_clip(scene_data)`

Generates scene compositions with:
- 3+ visual elements (emoji/shapes as stand-ins for real concepts)
- Animated elements with varied motion paths (position, rotation, scale)
- Color grading per emotion palette
- Subtle camera movement (Ken Burns effect: slow zoom/pan)
- Background gradient matching the emotion color

#### `make_motion_graphic_clip(shot_data)`

Creates motion graphics with:
- Kinetic typography — words animate on in sequence
- Particle background systems (stars, bubbles, sparks — matching emotion)
- Progress bars, counters, charts that animate
- Morphing shapes (circle → square → star for transformation visuals)

#### `make_diagram_clip(shot_data)`

Renders diagrams:
- Tree diagrams, flowcharts, cycle diagrams
- Animated connections (lines draw themselves, nodes pulse)
- Labels fade in with connecting lines
- System architecture visualization

#### `make_stop_motion_clip(shot_data)`

Creates stop-motion sequences:
- Themed frame sequences (not random colors)
- Each frame advances the visual narrative
- Consistent color palette per scene

#### `make_ai_clip(shot_data)`

Generates abstract video:
- Evolving visual: noise → structure → recognizable form
- Dream-like transitions between concept states
- Abstract representation of the core idea

### Typography (`apply_typography`)

Text overlay with effects:
- Typewriter effect (character-by-character)
- Fade in key words with emphasis scale (bounce)
- Intelligent positioning (not always center)
- Underline/highlight effects on key phrases
- Font: system default bold (DejaVu Sans Bold), white or palette color

### Transitions

Between clips:
- **Fade through color** — matching next scene's palette
- **Slide** — direction matches camera movement
- **Scale zoom** — zoom in on last frame, zoom out on next
- **Wipe** — with animated element
- Fallback: cross-fade (0.3s)

### Audio Mixing (`stageMixVoiceover`)

Critical function that mixes voiceover into the final video:

1. Check for existing `no_audio.mp4` (video without audio)
2. Check for voiceover WAV file
3. If both exist, compose final video:
   - Load video
   - Load voiceover audio
   - Load background music (if exists)
   - Normalize audio levels
   - Duck music during voiceover speech
   - Write final MP4 with AAC audio codec
4. If voiceover missing, try to rename `no_audio.mp4` to final output

Audio spec:
- Codec: AAC (`libfdk_aac` or `aac`)
- Sample rate: 44100 Hz
- Audio bitrate: 192k
- Channels: mono for voiceover, stereo for final mix

### Watermark

- Subtle, low opacity (0.15)
- Positioned bottom-right
- Text: "OpenStudio AI"
- Rendered as semi-transparent overlay

## Rendering Pipeline

```
For each scene:
  For each shot in scene:
    Select clip function based on asset type
    Apply color grading (emotion palette color overlay)
    Apply typography (if configured)
    Add to clip sequence

Add transitions between clips
Apply watermark
Add voiceover audio
Write final MP4
```

## Key Fixes Applied

- **Audio mixing** — was missing entirely; added `stageMixVoiceover()` after both render paths
- **AAC codec** — uses `libfdk_aac` with fallback to `aac`
- **Audio normalization** — voiceover volume boosted to 1.5×, background music ducked during speech
- **Error resilience** — if render fails but `no_audio.mp4` exists, attempts audio mix anyway
