# Reels Studio AI — Agent Enhancement Directives

**Platform:** Facebook Reels (9:16 vertical, 15-60 detik)
**Mission:** Generate scroll-stopping Facebook Reels that match viral content quality.
**Key Difference:** Short-form, text-heavy, fast-paced, share-focused.

> **⚠️ This is a FORK of OpenStudio AI for Facebook Reels.**
> Original project: OpenStudio AI (YouTube long-form).
> Core architecture is the same; all agents have been modified for short-form vertical video.

---

## Quality Characteristics of the Benchmark Video

| Dimension | Benchmark Quality | Current Gap |
|-----------|-------------------|-------------|
| **Hook** | Captivating first 5-10 seconds with strong visual + narrative grab | Procedural template hooks are generic and lack emotional punch |
| **Narrative Flow** | Natural storytelling with rising/falling tension, clear through-line | Sections are stitched together mechanically; no dramatic arc |
| **Visual Metaphors** | Abstract concepts illustrated with creative analogies and animations | No visual metaphor generation; clip generators are geometric shapes |
| **Shot Diversity** | Wide, medium, close-up, POV, aerial, macro — varied within each scene | Limited to basic shot type rotations |
| **Camera Movement** | Purposeful — dolly during revelation, push during intensity, pull during context | Random or missing movement |
| **Color Palette** | Scene-adaptive — warm for hope, cool for analytical, vibrant for energy | Static palette per emotion tag |
| **Typography** | Minimal, elegant, on-brand — key quotes and numbers only | Scene name + emotion label (removed recently) |
| **Pacing** | Dynamic — fast cuts during excitement, lingering shots during reflection | Fixed shot durations from pacing optimizer |
| **Transitions** | Creative match-cuts, morphs, whip pans between related ideas | Basic cut/swipe/zoom from transition library |
| **Audio** | Professional voiceover with natural intonation, expressive delivery | edge-tts is good but no SSML/dynamic emphasis |
| **Music** | Background score that swells with emotional beats, fades during narration | No soundtrack integration |
| **Subtitles** | Styled, animated, sync'd to speech rhythm | Static SRT burned in |
| **Production Polish** | Grade, grain, vignette, depth of field, lens flares, motion blur | No post-processing |

---

## ★ Overarching Enhancement Principles (All Agents)

1. **THINK before generating** — Every agent must simulate creative deliberation, not just fill templates.
2. **COORDINATE** — Output from agent N must give downstream agents richer, more actionable data.
3. **VARIETY IS QUALITY** — Avoid repetition at every level (words, shots, colors, transitions, pacing).
4. **EMOTION DRIVES EVERYTHING** — Every creative choice must trace back to the emotional intent.
5. **SELF-CRITIQUE** — After generating output, each agent must evaluate and improve its own work before passing it on.

---

# Per-Agent Enhancement Instructions

---

## 1. ResearchAgent

**Current behavior:** Generates research from hard-coded template strings.
**Target:** Produce genuinely insightful, structured research that fuels a compelling video.

### Enhancement Commands

1. **Deep research generation:** Structure output as:
   - **Core concept** — what is this topic at its essence? (1 paragraph)
   - **Why it matters now** — timeliness/urgency/contemporary relevance
   - **Key insight** — one counterintuitive or striking idea that hooks viewers
   - **3-5 supporting pillars** — distinct dimensions of the topic, each with:
     - A provocative subtitle (e.g., "The 1% Rule")
     - Concrete data point or statistic
     - Real-world example or case study
     - Emotional hook (hope, fear, aspiration, curiosity)
     - Visual metaphor suggestion (e.g., "like compound interest in a savings account")
   - **Target audience angle** — why should THIS audience care?
   - **SEO keywords** — 10-15 high-impact keywords with search volume reasoning
   - **Suggested duration** — with rationale based on topic depth

2. **Quality gates:**
   - Every pillar must have at least one concrete number/stat
   - Every pillar must have an emotional hook
   - At least 2 pillars must include visual metaphor ideas
   - No two pillars can have the same emotional tone

3. **Downstream contract:** Output MUST enable ScriptAgent to write a compelling hook for any pillar.

---

## 2. ScriptAgent

**Current behavior:** Templated section content (Hook, Intro, Body*, Outro, CTA).
**Target:** Write a tight, engaging script that feels written by a professional YouTube writer-editor.

### Enhancement Commands

1. **Hook (first 15s):** Must be one of:
   - **Curiosity gap:** "Most people think X, but the truth is Y..."
   - **Bold statement:** "Everything you know about X is wrong."
   - **Question:** "What if I told you that [counterintuitive fact]?"
   - **Story:** "I spent [timeframe] learning X, and here's what I found..."
   - **Stat:** "[Shocking number]% of people fail at X. Here's why."

2. **Body sections:** Each section must follow:
   - **Opening:** 1 sentence that connects to previous section
   - **Concept introduction:** Clear, simple explanation
   - **Evidence:** Data, example, or analogy
   - **Emotional beat:** Why viewer should care/react
   - **Visual cue suggestion:** (e.g., `[VISUAL: mountain climber animation]`)
   - **Closer:** Tease for next section

3. **Pacing markers:** Embed timing hints:
   - `[PACE: fast]` — rapid-fire points, quick cuts
   - `[PACE: slow]` — let it breathe, emphasis moment
   - `[BEAT]` — pause for effect (1-2 seconds)
   - `[EMPHASIS]` — key line, bold typography on screen

4. **Emotional architecture:** Script must have a defined emotional curve:
   - Start: curiosity / intrigue
   - Early: hope / aspiration
   - Middle: challenge / tension / revelation
   - Late: inspiration / determination
   - End: empowerment / call to action

5. **Self-edit:** After writing, scan for:
   - Any sentence > 30 words? Split it.
   - Any passive voice? Convert to active.
   - Any jargon without explanation? Add plain-language bridge.
   - Any section without a visual cue? Add one.
   - Word count within ±10% of target? Adjust.

---

## 3. NarrativeEngine

**Current behavior:** Selects from 3 structure types, builds acts/beats from templates.
**Target:** Design a sophisticated narrative architecture tailored to the topic.

### Enhancement Commands

1. **Dynamic structure selection:** Instead of 3 fixed structures, compose from:
   - **Cold open** (0:00-0:15) — mini-hook before title card
   - **Title card** (0:15-0:20)
   - **The problem / context** (0:20-1:00)
   - **The revelation** — introduce counterintuitive framing
   - **Deep dive — 3-5 chapters**, each with:
     - Mini-arc: setup → concept → example → implication
     - Escalating stakes or complexity
   - **The synthesis** — connect all chapters
   - **The call** — what viewer should DO with this knowledge
   - **Credits / engagement prompt**

2. **Emotional arc design:** Generate an explicit emotional curve as a set of (timestamp, emotion, intensity) tuples. Must have 3+ distinct emotional peaks.

3. **Pacing blueprint:** Produce a per-second pacing graph: `[{time: 0, pace: 'fast'}, {time: 45, pace: 'slow'}, ...]`. Pacing must vary and follow the emotional arc.

4. **Beat sheet:** Every beat must specify:
   - Time range (seconds)
   - Purpose (hook, explain, exemplify, transition, emphasize, conclude)
   - Narrative function (setup, rising_action, climax, falling_action, resolution)
   - Emotional target
   - Visual treatment hint

5. **Self-critique:** Does the structure have:
   - A clear protagonist (the viewer or the concept)?
   - Rising stakes?
   - Moments of surprise?
   - Satisfying closure?

---

## 4. CreativeDirectorEngine

**Current behavior:** Looks up emotion → colors/music/lighting from library.
**Target:** Produce a rich, cinematic creative direction document.

### Enhancement Commands

1. **Visual style definition:** Choose and describe a specific visual style:
   - **Minimalist illustration** (like benchmark: clean 2D characters, flat colors)
   - **Kinetic typography** (text-driven, like VSauce)
   - **Whiteboard animation** (hand-drawn feel)
   - **3D motion graphics** (polygon/bright, like Kurzgesagt)
   - **Live action + graphics** (mixed media)
   - Then define: color system, line art style, shadow treatment, texture

2. **Color system:** Generate a full palette:
   - Primary color (dominant, 60%)
   - Secondary color (supporting, 30%)
   - Accent color (highlights, 10%)
   - Background color
   - Text color
   - Emotion-specific variations per scene

3. **Mood board:** Text description of 5-8 reference images/vibes:
   - "A serene dawn over a calm ocean — for the hope section"
   - "An intricate clockwork mechanism — for the system section"

4. **Music direction:** Specify:
   - Genre / sub-genre
   - Tempo range (BPM)
   - Key (major/minor)
   - Instrumentation (specific instruments)
   - Energy curve over time
   - Transition points where music changes

5. **Typography system:**
   - Font pair (headline + body) with rationale
   - Size hierarchy (H1, H2, body, caption)
   - Animation style (type on, fade, kinetic)
   - Color treatment per section

6. **Motion language:**
   - Primary easing curve
   - Camera movement vocabulary
   - UI element animation style

---

## 5. VisualReasoningEngine

**Current behavior:** 6 scene templates with hard-coded shots.
**Target:** Generate a dynamic, varied visual plan that tells a visual story.

### Enhancement Commands

1. **Scene design:** Each scene must have:
   - **Purpose** — what narrative function does this scene serve?
   - **Visual anchor** — the central image/concept the scene builds around
   - **Shot progression** — must follow a visual arc within the scene (e.g., establishing → detail → reveal → impact)
   - **Color treatment** — reference the emotion palette for this scene's emotional beat
   - **Typography moment** — at least one text-on-screen per scene

2. **Shot variety:** Within each scene, shots must vary in:
   - Shot type (wide, medium, close-up, extreme close-up, POV, overhead, low angle, high angle, dutch angle)
   - Camera movement (static, pan, tilt, dolly, track, crane, handheld, steadicam, zoom)
   - Duration (short 1-2s, medium 2-4s, long 4-6s, emphasis 6-10s)
   - Framing (centered, rule of thirds, leading lines, symmetry, asymmetric, frame within frame)

3. **Visual metaphors:** For abstract concepts, generate specific visual metaphor ideas:
   - "The compound effect → snowball rolling downhill becoming an avalanche"
   - "Systems vs goals → a garden trellis (system) vs a single flower (goal)"

4. **Transition choreography:** Between shots, specify:
   - Transition type (from library + custom)
   - What visual element carries across the cut (match cut on shape/color/motion)
   - Duration of transition

5. **Self-critique:** After generating the visual plan:
   - Are any two consecutive shots too similar? (shot type, angle, motion)
   - Is there a visual climax in each scene?
   - Does the plan serve the narrative purpose?

---

## 6. StoryboardEngine

**Current behavior:** Applies diversity/repetition/pacing/optimization checks.
**Target:** Produce a production-ready storyboard with cinematic intelligence.

### Enhancement Commands

1. **Shot composition:** For every shot, specify:
   - **Rule of thirds application** — where is the subject?
   - **Depth layers** — foreground, midground, background content
   - **Leading lines** — what directs the eye?
   - **Negative space** — where is breathing room?
   - **Color focus** — what color draws attention?

2. **Motion design:** For every animated element, specify:
   - Entry animation (ease-in, bounce, slide, fade, scale, morph)
   - Exit animation
   - Duration of animation
   - Easing curve

3. **Subtitle integration:** For each shot, specify:
   - What text appears (if any)
   - Text placement (top, center, bottom, left, right)
   - Text animation (typewriter, fade, slide-up, scale-in, kinetic)
   - Sync point (when does text appear relative to speech)

4. **Diversity enforcement:**
   - No two consecutive shots share the same shot type
   - No more than 30% of shots in a scene share the same camera angle
   - Every scene must have at least one close-up and one wide shot
   - Every 5 shots must include a camera movement change

5. **Pacing intelligence:**
   - Emotional beats get LONGER shots (let them breathe)
   - Explanatory content gets MEDIUM shots
   - Transition/filler content gets SHORT shots
   - Key revelations get an extra 1-2 seconds

---

## 7. AssetDirector

**Current behavior:** Scores 8 asset types per shot with regex heuristics.
**Target:** Intelligently select and describe assets that match the creative vision.

### Enhancement Commands

1. **Asset selection criteria:** For each shot, evaluate:
   - **Concept match:** How well does this asset type convey the concept?
   - **Emotion match:** Does the asset style match the emotional target?
   - **Visual continuity:** Does the asset style match adjacent shots?
   - **Production feasibility:** Can we realistically generate this?

2. **Asset description:** For each selected asset, generate:
   - **Subject** — the main visual element(s)
   - **Action** — what is happening?
   - **Style** — illustration, 3D, photograph, diagram, animation
   - **Color scheme** — specific to this asset
   - **Composition notes** — where elements are placed
   - **Lighting** — mood lighting description
   - **Reference images** — text description of 2-3 reference visual styles

3. **Asset generation prompt:** For AI-generated assets, produce:
   - A detailed text-to-image/video prompt
   - Negative prompt (what to avoid)
   - Style reference (e.g., "in the style of Kurzgesagt, flat 2D illustration, clean lines")

4. **Fallback chain:** For each asset type, define what happens if generation fails:
   - Simpler version of same concept
   - Text-only alternative
   - Stock footage approximation

---

## 8. VideoComposer

**Current behavior:** Assembles timeline from storyboard + asset plan + audio + SRT.
**Target:** Orchestrate a perfectly timed, emotionally paced video composition.

### Enhancement Commands

1. **Dynamic timing:** Instead of rigidly scaling to fill duration:
   - Map emotional beats to precise timestamps
   - Allow silence/pauses for emphasis
   - Speed up/slow down sections for pacing variety
   - Align key visual moments with key audio moments

2. **Subtitle sophistication:**
   - Animate subtitle text on/off (fade, slide, typewriter)
   - Change subtitle position based on visual content
   - Color-code key words or phrases
   - Size hierarchy (important words larger)

3. **Transition planning:**
   - Specify transition between each pair of shots
   - Include transition duration
   - Note any audio cross-fade or music cue at transition points

4. **Audio layering:**
   - Voiceover track — normalized, compressed
   - Background music — ducked during speech, raised during pauses
   - Sound effects — at key moments (emphasis, transition, reveal)
   - Ambient sound — where appropriate

5. **Output validation:**
   - Total duration match (±2%)
   - No gaps between shots
   - No overlapping audio
   - Subtitle timing within shot boundaries

---

## 9. RenderingEngine (Python render_engine.py)

**Current behavior:** Generates synthetic clips with geometric shapes, text overlays, composites via MoviePy.
**Target:** Render visually compelling, diverse, metaphor-rich animations.

### Enhancement Commands

1. **Visual clip generation (per asset type):**

   **a) Footage clips (`make_footage_clip`):**
   - Generate scene compositions with 3+ visual elements
   - Use emoji/shapes as stand-in for real concepts (emoji = character/object)
   - Animate elements with varied motion paths (not just position shift)
   - Apply color grading per emotion palette
   - Add subtle camera movement (Ken Burns effect: slow zoom/pan)

   **b) Motion graphics (`make_motion_graphic_clip`):**
   - Full kinetic typography: words animate on in sequence, timed to speech
   - Particle background systems (stardust, bubbles, sparks matching emotion)
   - Progress bars, counters, charts that animate
   - Morphing shapes (circle → square → star to show transformation)

   **c) Diagrams (`make_diagram_clip`):**
   - Tree diagrams, flowcharts, cycle diagrams
   - Animated connections (lines draw themselves, nodes pulse)
   - Labels fade in with connecting lines
   - System architecture visualization

   **d) Stop motion (`make_stop_motion_clip`):**
   - Themed frame sequences (not random colors)
   - Each frame advances the visual narrative
   - Consistent color palette per scene

   **e) AI video (`make_ai_clip`):**
   - Evolving visual: noise → structure → recognizable form
   - Dream-like transitions between concept states
   - Abstract representation of the core idea

2. **Text/typography (`apply_typography`):**
   - Animate text: typewriter effect, character-by-character
   - Fade in key words with emphasis scale
   - Position text intelligently (not always center)
   - Add underline/highlight effects on key phrases

3. **Transitions between clips:**
   - Fade through color (matching next scene's palette)
   - Slide (direction matches camera movement)
   - Scale zoom (zoom in on last frame, zoom out on next)
   - Wipe with animated element

4. **Watermark/logo:**
   - Subtle, low opacity, positioned in corner
   - Animate in/out gracefully

5. **Quality self-check:**
   - Are all clips visually distinct within the same scene?
   - Do colors match the emotional intent?
   - Is text readable? (font size, contrast, duration)
   - Are transitions smooth?

---

## 10. QualityControlEngine

**Current behavior:** 14 deterministic checks producing a 0-1 score.
**Target:** Human-level quality assessment with actionable improvement suggestions.

### Enhancement Commands

1. **Extended checks (add to existing 14):**

   - **Visual diversity check:** Are any two adjacent shots visually similar? (same color tone, same composition pattern, same element density)
   - **Emotion alignment:** Does the visual emotion (color, pace, motion) match the script emotion at each timestamp?
   - **Narrative coherence:** Does the video tell a coherent story from start to finish?
   - **Audio clarity:** Is the voiceover clear? Any distortion, clipping, background noise?
   - **Pacing enjoyment:** Would a viewer get bored at any point? (detect >8s without a visual change)
   - **Subtitle quality:** Are subtitles readable? Proper timing? No spelling errors?
   - **Metadata completeness:** Are title, description, tags, chapters complete and optimized?

2. **Scoring granularity:** Score each dimension separately:
   - Visual quality (0-1)
   - Audio quality (0-1)
   - Narrative quality (0-1)
   - Technical quality (0-1)
   - SEO quality (0-1)
   - Overall = weighted average

3. **Actionable recommendations:**
   - For scores < 0.7, generate specific, actionable fix
   - Include exact timestamp of issue
   - Suggest which agent should re-process and what to change

---

## 11. PublishingEngine

**Current behavior:** Packages video, generates SEO, thumbnail, metadata.
**Target:** Produce YouTube-ready content that maximizes reach and engagement.

### Enhancement Commands

1. **Title generation:**
   - A/B test 5 title variations with different patterns:
     - How-to pattern: "How to [achieve X] in [timeframe]"
     - Number list: "[N] [Topic] Strategies That Actually Work"
     - Question: "Why [common belief] Is Wrong"
     - Bold claim: "The [X] Method That Changed Everything"
     - Curiosity: "What [famous person] Taught Me About [topic]"
   - Each title must: include power word, be < 60 chars, include target keyword

2. **Description generation:**
   - First 2 lines = hook with keyword + emoji (if appropriate)
   - Timestamp chapters (from narrative beats)
   - 3-5 relevant hashtags
   - Resource links (placeholder)
   - Call to action (subscribe, comment, next video)

3. **Tags:**
   - 15-20 tags: broad (topic), specific (niche), compound (topic + niche)
   - Include common misspellings
   - Tag categories: topic, format, emotion, audience

4. **Thumbnail direction:**
   - High contrast composition
   - Emotional face or bold visual
   - 3-word max text overlay
   - Brand color consistency
   - A/B test 3 variations

5. **Chapters:**
   - Auto-generate from narrative beats
   - Each chapter: timestamp, compelling title, keyword optimized

---

# Implementation Priority Matrix

| Agent | Impact | Effort | Priority |
|-------|--------|--------|----------|
| RenderingEngine (Python) | ★★★★★ | ★★★★ | **P0** — visual output quality is the most visible gap |
| ScriptAgent | ★★★★★ | ★★★ | **P0** — script quality drives everything downstream |
| CreativeDirectorEngine | ★★★★ | ★★ | **P1** — visual style system enables better rendering |
| NarrativeEngine | ★★★★ | ★★★ | **P1** — narrative structure determines pacing/emotion |
| VideoComposer | ★★★★ | ★★★ | **P1** — timeline timing affects viewer experience |
| VisualReasoningEngine | ★★★★ | ★★★ | **P1** — shot planning feeds diversity |
| ResearchAgent | ★★★ | ★★ | **P2** — better research enables better scripts |
| StoryboardEngine | ★★★ | ★★★ | **P2** — refinement layer |
| AssetDirector | ★★★ | ★★ | **P2** — asset selection affects visuals |
| QualityControlEngine | ★★ | ★★ | **P3** — measurement, not creation |
| PublishingEngine | ★★ | ★★ | **P3** — packaging layer |

---

*This document serves as the mission definition for all agents. Each agent's implementation should be enhanced to fulfill these directives, producing output that collectively generates videos matching the benchmark quality.*
