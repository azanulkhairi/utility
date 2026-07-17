import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { CreativeDirectionOutput, BeatCreativeDirection } from './CreativeDirectorEngine';
import { ScriptOutput, ScriptParagraph } from './ScriptAgent';
import { ILLMClient } from '../../infrastructure/llm/ILLMClient';
import { buildLLMChain } from '../../infrastructure/llm/llmChain';
import { getCategory, ContentCategory } from '../categories/types';
import * as fs from 'fs';
import * as path from 'path';

const CONCURRENCY_LIMIT = 3;
const LLM_TIMEOUT_MS = 120000;

// ── Input types ──────────────────────────────────────────────────────────────

export interface VisualReasoningInput {
  creativeDirection: CreativeDirectionOutput;
  script?: ScriptOutput;
  duration?: number;
  outputFormat?: string;
  /** Format video: 'short' (vertikal 9:16) atau 'standard' (16:9). Default 'standard'. */
  videoType?: string;
  /** Kategori konten terdeteksi — memengaruhi baseline gaya visual (visualStyle/music/color/energy). */
  contentCategory?: string;
}

// ── Step 1 output ────────────────────────────────────────────────────────────

export interface ConceptExtraction {
  coreMessage: string;
  supportingMessage: string;
  audienceTakeaway: string;
  psychologicalTrigger: string;
  learningObjective: string;
}

// ── Step 2 ───────────────────────────────────────────────────────────────────

export type ConceptCategory =
  | 'Historical' | 'Business' | 'Scientific' | 'Emotional'
  | 'Psychological' | 'Physical' | 'Political' | 'Economic'
  | 'Mathematical' | 'Philosophical' | 'Behavioral';

// ── Step 3 ───────────────────────────────────────────────────────────────────

export interface DirectnessDecision {
  canShowDirectly: boolean;
  reason: string;
}

// ── Step 4 ───────────────────────────────────────────────────────────────────

export interface Metaphor {
  label: string;
  description: string;
}

// ── Step 5 ───────────────────────────────────────────────────────────────────

export interface MetaphorScore {
  label: string;
  visualBeauty: number;
  easyUnderstanding: number;
  animationPotential: number;
  originality: number;
  emotionalImpact: number;
  retention: number;
  total: number;
}

// ── Step 6 ───────────────────────────────────────────────────────────────────

export interface BestMetaphor {
  label: string;
  totalScore: number;
  why: string;
}

// ── Step 7-8 ─────────────────────────────────────────────────────────────────

export type VisualStyle =
  | 'Documentary' | 'Macro' | 'Archive' | 'Paper Cut' | 'Blueprint'
  | 'Infographic' | 'Whiteboard' | 'Physics' | 'Stop Motion' | 'Real Footage'
  | 'Street' | 'Corporate' | 'Minimal' | 'Historical' | 'AI Video'
  | 'Magazine' | 'Lifestyle' | 'Sketch' | '3D' | 'Clay' | 'Typography';

export interface CinematicScene {
  name: string;
  purpose: string;
  emotion: string;
  camera: string;
  movement: string;
  lighting: string;
  composition: string;
  motion: string;
  transition: string;
  visualStyle: VisualStyle;
  duration: number;
  visualConcept?: string;
}

// ── Backward-compatible types (consumed by StoryboardEngine) ─────────────────

export type VisualCategory =
  | 'real_world' | 'motion_graphic' | 'diagram' | 'stop_motion' | 'ai_video' | 'ai_image';

export type AssetPriority =
  | 'real_footage' | 'stock_footage' | 'local_footage' | 'motion_graphic'
  | 'diagram' | 'stop_motion' | 'ai_video' | 'ai_image';

export interface VisualDecision {
  paragraphId: string;
  narrationSnippet: string;
  communicationGoal: string;
  visualCategory: VisualCategory;
  visualLanguage: string;
  visualMetaphor?: string;
  cameraStyle: string;
  lighting: string;
  shotTypes: string[];
  motion: string;
  assetPriority: AssetPriority[];
  isAbstract: boolean;
  fallbackRecommendation?: { primary: AssetPriority; reason: string };
}

export interface VisualShot {
  id: string; sceneOrder: number; shotType: string; cameraAngle: string;
  cameraMovement: string; focalLength: string; framing: string; duration: number;
  composition: string[]; visualFocus: string; emotionalTarget: string;
}

export interface LightingPlan {
  setup: string; temperature: string; intensity: string; keyLight: string;
  fillLight: string; backLight: string; specialEffects?: string; confidence: number; reasoning: string;
}

export interface TransitionPlan {
  inType: string; outType: string; duration: number; effect: string; confidence: number; reasoning: string;
}

export interface VisualScene {
  order: number; name: string; shots: VisualShot[]; lighting: LightingPlan;
  transition: TransitionPlan; duration: number; mood: string; colorFocus: string[];
  communicationGoal: string; confidence: number; reasoning: string;
}

// ── Paragraph-level analysis output ──────────────────────────────────────────

export interface ParagraphVisualAnalysis {
  paragraphId: string;
  narrationSnippet: string;
  estimatedDuration: number;
  step1: ConceptExtraction;
  step2: ConceptCategory;
  step3: DirectnessDecision;
  step4: Metaphor[];
  step5: MetaphorScore[];
  step6: BestMetaphor;
  step7: CinematicScene[];
}

// ── Plan output ──────────────────────────────────────────────────────────────

export interface VisualPlanOutput {
  projectTitle: string;
  creativeDirectionSummary: string;
  analyses: ParagraphVisualAnalysis[];
  scenes: CinematicScene[];
  totalDuration: number;
  shotCount: number;
  technicalSpecs: {
    resolution: string;
    frameRate: number;
    colorSpace: string;
    aspectRatio: string;
  };
  metadata: {
    agentId: string;
    agentVersion: string;
    generatedAt: number;
    processingTimeMs: number;
    analysisCount: number;
    sceneCount: number;
    critiqueNotes?: string[];
    critiqueCount?: number;
    [key: string]: unknown;
  };
}

// ── Agent ────────────────────────────────────────────────────────────────────

// =============================================================================
// MISSION
// =============================================================================
// You are NOT a visual classifier.
// You are NOT a prompt generator.
// You are NOT an image generator.
// You are an Oscar-level Documentary Visual Director.
// Your responsibility is understanding ideas.
// Never convert narration directly into visuals.
// Always understand the meaning first.
// =============================================================================

export class VisualReasoningEngine extends BaseAgent {
  readonly id = 'visual-reasoning-engine';
  readonly name = 'Oscar-Level Visual Director';
  readonly version = '4.0.0';
  readonly description = 'Understands ideas first, then generates metaphor-driven cinematic scene concepts with visual style diversity';
  readonly capabilities: string[] = [
    'concept_extraction', 'metaphor_generation', 'metaphor_scoring',
    'cinematic_scene_design', 'visual_style_diversity',
  ];

  private outputDir = 'output';
  /** Chain LLM ber-backup: openrouter(free) -> gemini -> openrouter(paid) -> groq -> ollama. */
  private llmClients: ILLMClient[] = [];

  async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    this.llmClients = buildLLMChain({
      ollamaBaseUrl: String(context.config['ollamaBaseUrl'] || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'),
      ollamaModel: String(context.config['ollamaModel'] || process.env.OLLAMA_MODEL || 'qwen3:14b'),
    });
    return result;
  }

  async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    const startTime = Date.now();
    this.setStatus('busy');
    try {
      const visualInput = input as unknown as VisualReasoningInput;
      if (!visualInput.creativeDirection) {
        return Result.fail(new Error('VisualReasoningEngine: creative direction data is required'));
      }
      const plan = await this.createVisualPlan(visualInput);
      plan.metadata.processingTimeMs = Date.now() - startTime;
      await this.saveOutput(plan, correlationId);
      this.setStatus('ready');
      return Result.ok(plan as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }

  // ── Main pipeline ──────────────────────────────────────────────────────────

  private async createVisualPlan(input: VisualReasoningInput): Promise<VisualPlanOutput> {
    const direction = input.creativeDirection;
    const script = input.script;
    const paragraphs: ScriptParagraph[] = script?.paragraphs ?? [];
    const category = getCategory(input.contentCategory);

    const beatByParagraph = new Map<string, BeatCreativeDirection>();
    for (const b of direction.beatDirections) {
      beatByParagraph.set(b.beatId, b);
    }

    // When script is empty/missing, generate from creative direction beats instead
    if (paragraphs.length === 0) {
      return this.createPlanFromBeats(direction, category, input.videoType);
    }

    const analyses = await this.runConcurrent(
      paragraphs,
      (p) => this.analyzeParagraph(p, beatByParagraph.get(p.id), category)
    );

    return this.buildOutput(direction, analyses, input.videoType);
  }

  private async createPlanFromBeats(direction: CreativeDirectionOutput, category: ContentCategory, videoType?: string): Promise<VisualPlanOutput> {
    const analyses = await this.runConcurrent(
      direction.beatDirections,
      (beat) => this.analyzeFromBeat(beat, category)
    );
    return this.buildOutput(direction, analyses, videoType);
  }

  private buildOutput(direction: CreativeDirectionOutput, analyses: ParagraphVisualAnalysis[], videoType?: string): VisualPlanOutput {
    const isShort = (videoType || 'standard').toLowerCase() === 'short';
    const resolution = isShort ? '1080x1920' : '1920x1080';
    const aspectRatio = isShort ? '9:16' : '16:9';

    const allScenes: CinematicScene[] = [];
    const styleCount = new Map<VisualStyle, number>();
    const conceptUsageTracker = new Map<string, number>();

    for (const a of analyses) {
      for (const scene of a.step7) {
        if (scene.visualConcept) {
          const conceptCount = conceptUsageTracker.get(scene.visualConcept) ?? 0;
          if (conceptCount >= 2) {
            const altStyles: VisualStyle[] = ['AI Video', 'Physics', 'Stop Motion', 'Infographic', 'Paper Cut', 'Macro', 'Whiteboard'];
            scene.visualStyle = altStyles[Math.floor(Math.random() * altStyles.length)];
            scene.visualConcept = undefined;
          } else {
            conceptUsageTracker.set(scene.visualConcept, conceptCount + 1);
          }
        }
        const count = styleCount.get(scene.visualStyle) ?? 0;
        if (count >= 2) continue;
        styleCount.set(scene.visualStyle, count + 1);
        allScenes.push(scene);
      }
    }

    const totalDuration = allScenes.reduce((s, sc) => s + sc.duration, 0);

    // ── Shot Progression (expand each scene into multi-shot arc) ────────
    const expandedScenes: CinematicScene[] = [];
    let prevVisualConcept: string | undefined;
    for (let si = 0; si < allScenes.length; si++) {
      const shots = this.expandShots(allScenes[si], si);
      const choreographed = this.addTransitionsToExpandedShots(shots, si, prevVisualConcept);
      expandedScenes.push(...choreographed);
      prevVisualConcept = allScenes[si].visualConcept;
    }

    // ── Self-Critique (Step 9) ──────────────────────────────────────────
    const draftPlan: VisualPlanOutput = {
      projectTitle: direction.projectTitle,
      creativeDirectionSummary: direction.overallCreativeVision,
      analyses,
      scenes: expandedScenes,
      totalDuration,
      shotCount: expandedScenes.length,
      technicalSpecs: {
        resolution,
        frameRate: 30,
        colorSpace: 'Rec.709',
        aspectRatio,
      },
      metadata: {
        agentId: this.id,
        agentVersion: this.version,
        generatedAt: Date.now(),
        processingTimeMs: 0,
        analysisCount: analyses.length,
        sceneCount: expandedScenes.length,
      },
    };

    const critique = this.critiqueVisualPlan(draftPlan);
    const finalPlan = critique.improvedPlan;

    // Attach critique notes to metadata
    finalPlan.metadata = {
      ...finalPlan.metadata,
      critiqueNotes: critique.notes,
      critiqueCount: critique.notes.length,
    };

    return finalPlan;
  }

  // ── 8-Step analysis per paragraph ──────────────────────────────────────────

  private async analyzeParagraph(
    para: ScriptParagraph,
    beat?: BeatCreativeDirection,
    category?: ContentCategory
  ): Promise<ParagraphVisualAnalysis> {
    const text = para.voice_text;
    const snippet = text.length > 120 ? text.slice(0, 117) + '...' : text;

    // Try LLM for full 8-step analysis
    try {
      const llmAnalysis = await this.generateAnalysisViaLLM(text, para.purpose, para.id, para.estimated_duration, category);
      if (llmAnalysis) return llmAnalysis;
    } catch (e) {
      console.warn(`[VisualReasoningEngine] LLM analysis failed for para ${para.id}, using templates:`, String(e));
    }

    // FALLBACK: template-driven 8-step analysis
    const step1 = this.extractConcept(text, para.purpose);
    const step2 = this.classifyConcept(text, para.purpose, beat);
    const step3 = this.decideDirectness(step2, step1);
    const step4 = step3.canShowDirectly ? [] : this.generateMetaphors(step1, step2);
    const step5 = step4.map((m) => this.scoreMetaphor(m));
    const step6 = step5.length > 0
      ? this.pickBest(step5)
      : { label: '(real-world footage)', totalScore: 10, why: 'Concept can be shown directly; no metaphor needed.' };
    const step7 = this.generateScenes(step1, step2, step6, step3, para, beat, category);

    return { paragraphId: para.id, narrationSnippet: snippet, estimatedDuration: para.estimated_duration, step1, step2, step3, step4, step5, step6, step7 };
  }

  private async analyzeFromBeat(beat: BeatCreativeDirection, category?: ContentCategory): Promise<ParagraphVisualAnalysis> {
    const text = `${beat.emotion} ${beat.energy} ${beat.pace} ${beat.sourceBeatType}`;
    const snippet = text.length > 120 ? text.slice(0, 117) + '...' : text;
    const purpose = beat.sourceBeatType || 'explanation';

    try {
      const llmAnalysis = await this.generateAnalysisViaLLM(text, purpose, beat.beatId, beat.beatDuration ?? 16, category);
      if (llmAnalysis) return llmAnalysis;
    } catch (e) {
      console.warn(`[VisualReasoningEngine] LLM analysis failed for beat ${beat.beatId}, using templates:`, String(e));
    }

    const step1 = this.extractConcept(text, purpose);
    const step2 = this.classifyConcept(text, purpose, beat);
    const step3 = this.decideDirectness(step2, step1);
    const step4 = step3.canShowDirectly ? [] : this.generateMetaphors(step1, step2);
    const step5 = step4.map((m) => this.scoreMetaphor(m));
    const step6 = step5.length > 0 ? this.pickBest(step5) : { label: '(real-world footage)', totalScore: 10, why: 'Concept can be shown directly; no metaphor needed.' };
    const step7 = this.generateScenes(step1, step2, step6, step3, null, beat, category);

    return { paragraphId: beat.beatId, narrationSnippet: snippet, estimatedDuration: beat.beatDuration ?? 16, step1, step2, step3, step4, step5, step6, step7 };
  }

  private creativeBaselineNote(category?: ContentCategory): string {
    if (!category) return '';
    const c = category.creative;
    return `GAYA VISUAL TOPIK (kategori "${category.label}"):
- Visual style dasar: ${c.visualStyle}
- Music genre: ${c.musicGenre}
- Color mood: ${c.colorMood}
- Energy level: ${c.energy}
Gunakan gaya ini sebagai baseline konsisten untuk seluruh scene, sambil tetap variatif di level shot dan transisi.`;
  }

  private async generateAnalysisViaLLM(
    text: string,
    purpose: string,
    paragraphId: string,
    estimatedDuration: number,
    category?: ContentCategory
  ): Promise<ParagraphVisualAnalysis | null> {
    if (this.llmClients.length === 0) return null;
    if (text.length < 10) return null;

    const baseline = this.creativeBaselineNote(category);
    const prompt = `You are an Oscar-level Visual Director. Analyze this narration paragraph and produce a complete visual analysis.

Narration: "${text.slice(0, 1000)}"
Purpose: ${purpose}
${baseline}

Output JSON exactly:
{
  "step1": {
    "coreMessage": "The single core idea (1 sentence)",
    "supportingMessage": "Supporting evidence or context",
    "audienceTakeaway": "What the viewer should remember",
    "psychologicalTrigger": "The emotional trigger (Fear, Aspiration, Curiosity, Surprise, Empowerment, etc)",
    "learningObjective": "What the viewer learns"
  },
  "step2": "One category from: Historical, Business, Scientific, Emotional, Psychological, Physical, Political, Economic, Mathematical, Philosophical, Behavioral",
  "step3": {
    "canShowDirectly": true,
    "reason": "Why this can or cannot be shown with real footage"
  },
  "step4": [
    {"label": "Metaphor Name", "description": "How this metaphor illustrates the concept"}
  ],
  "step5": [
    {"label": "Metaphor Name", "visualBeauty": 0.0, "easyUnderstanding": 0.0, "animationPotential": 0.0, "originality": 0.0, "emotionalImpact": 0.0, "retention": 0.0}
  ],
  "step6": {
    "label": "Best metaphor label",
    "totalScore": 8.5,
    "why": "Why this metaphor is best"
  },
  "step7": [
    {
      "name": "Scene name",
      "purpose": "Narrative purpose",
      "emotion": "Emotional target",
      "camera": "Shot type and angle",
      "movement": "Camera movement description",
      "lighting": "Lighting setup description",
      "composition": "Composition technique",
      "motion": "Motion within the frame",
      "transition": "Transition to next scene",
      "visualStyle": "One of: Documentary, Macro, Infographic, Whiteboard, Physics, Stop Motion, 3D, AI Video, Minimal, Typography, Paper Cut, Blueprint, Sketch, Archive",
      "duration": 6
    }
  ]
}

Rules:
- step4: If abstract (canShowDirectly=false), generate 3-5 creative metaphors. If concrete (canShowDirectly=true), return empty array [].
- step5: Score each metaphor from 0.0 to 1.0 on each dimension. If no metaphors, return [].
- step7: Generate 3-5 scenes. Each scene must have a different visualStyle. Total duration should be ~${estimatedDuration}s.
- Metaphors must be ORIGINAL and fit the specific concept (not generic like "iceberg" for everything).
- Camera/movement/lighting should be specific and cinematic.`;

    const content = await this.callLLM(
      prompt,
      `Analyze this paragraph and create a visual plan.`,
      0.7,
      2048,
    );

    return this.safeParseVisualAnalysis(content, text, purpose, paragraphId, estimatedDuration);
  }

  private async callLLM(
    systemPrompt: string,
    userPrompt: string,
    temperature = 0.7,
    maxTokens = 4096,
  ): Promise<string> {
    const clients = this.llmClients.filter(Boolean);
    if (clients.length === 0) {
      throw new Error('No LLM client available');
    }
    let lastError: Error | null = null;
    for (const client of clients) {
      try {
        const response = await this.withTimeout(
          client.complete({
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
            temperature,
            maxTokens,
          }),
          LLM_TIMEOUT_MS,
        );
        return response.content;
      } catch (e) {
        lastError = e instanceof Error ? e : new Error(String(e));
        console.warn(`[VisualReasoningEngine] LLM call failed, trying next client: ${lastError.message}`);
      }
    }
    throw lastError || new Error('All LLM clients failed');
  }

  private safeParseVisualAnalysis(
    raw: string,
    text: string,
    _purpose: string,
    paragraphId: string,
    estimatedDuration: number
  ): ParagraphVisualAnalysis | null {
    try {
      const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*$/gm, '').trim();
      const json = JSON.parse(cleaned);
      if (!json.step1 || !json.step2 || !json.step7) return null;

      const snippet = text.length > 120 ? text.slice(0, 117) + '...' : text;
      const step1: ConceptExtraction = {
        coreMessage: json.step1.coreMessage || text.slice(0, 100),
        supportingMessage: json.step1.supportingMessage || '',
        audienceTakeaway: json.step1.audienceTakeaway || '',
        psychologicalTrigger: json.step1.psychologicalTrigger || 'Curiosity',
        learningObjective: json.step1.learningObjective || '',
      };
      const step2: ConceptCategory = (['Historical', 'Business', 'Scientific', 'Emotional', 'Psychological', 'Physical', 'Political', 'Economic', 'Mathematical', 'Philosophical', 'Behavioral'].includes(json.step2) ? json.step2 : 'Psychological') as ConceptCategory;
      const step3: DirectnessDecision = {
        canShowDirectly: json.step3?.canShowDirectly ?? false,
        reason: json.step3?.reason || '',
      };
      const step4: Metaphor[] = (Array.isArray(json.step4) ? json.step4 : []).map((m: any) => ({
        label: m.label || 'Unknown',
        description: m.description || '',
      })).filter((m: Metaphor) => m.label);
      const step5: MetaphorScore[] = (Array.isArray(json.step5) ? json.step5 : []).map((m: any) => ({
        label: m.label || '',
        visualBeauty: Number(m.visualBeauty) || 0.5,
        easyUnderstanding: Number(m.easyUnderstanding) || 0.5,
        animationPotential: Number(m.animationPotential) || 0.5,
        originality: Number(m.originality) || 0.5,
        emotionalImpact: Number(m.emotionalImpact) || 0.5,
        retention: Number(m.retention) || 0.5,
        total: 0,
      }));
      const step6: BestMetaphor = {
        label: json.step6?.label || step5.sort((a: MetaphorScore, b: MetaphorScore) => (b.visualBeauty + b.easyUnderstanding + b.animationPotential + b.originality + b.emotionalImpact + b.retention) - (a.visualBeauty + a.easyUnderstanding + a.animationPotential + a.originality + a.emotionalImpact + a.retention))[0]?.label || '(real-world footage)',
        totalScore: json.step6?.totalScore || 0,
        why: json.step6?.why || '',
      };
      const vs: VisualStyle[] = ['Documentary', 'Macro', 'Infographic', 'Whiteboard', 'Physics', 'Stop Motion', '3D', 'AI Video', 'Minimal', 'Typography', 'Paper Cut', 'Blueprint', 'Sketch', 'Archive'];
      const step7: CinematicScene[] = (Array.isArray(json.step7) ? json.step7 : []).map((s: any, i: number) => ({
        name: s.name || `Scene ${i + 1}`,
        purpose: s.purpose || '',
        emotion: s.emotion || 'Neutral',
        camera: s.camera || 'Medium shot',
        movement: s.movement || 'Static',
        lighting: s.lighting || 'Natural',
        composition: s.composition || 'Rule of thirds',
        motion: s.motion || 'Static',
        transition: s.transition || 'Cut',
        visualStyle: vs.includes(s.visualStyle) ? s.visualStyle : vs[i % vs.length],
        duration: Number(s.duration) || Math.floor(estimatedDuration / Math.max(json.step7.length, 1)),
      }));

      return { paragraphId, narrationSnippet: snippet, estimatedDuration, step1, step2, step3, step4, step5, step6, step7 };
    } catch {
      return null;
    }
  }

  // ── Step 1: Extract ────────────────────────────────────────────────────────

  private extractConcept(text: string, purpose: string): ConceptExtraction {
    const lower = text.toLowerCase();

    const coreMessage = this.extractCoreMessage(text, purpose);
    const supportingMessage = this.extractSupport(text, purpose);
    const audienceTakeaway = this.extractTakeaway(text, purpose);
    const psychologicalTrigger = this.detectTrigger(lower, purpose);
    const learningObjective = this.extractObjective(text, purpose);

    return { coreMessage, supportingMessage, audienceTakeaway, psychologicalTrigger, learningObjective };
  }

  private extractCoreMessage(text: string, _purpose: string): string {
    // Read the FULL text semantically, not just first sentence
    // Core message = what is the SINGLE idea this paragraph communicates?
    const sentences = text.split(/[.!?]/).filter(s => s.trim().length > 0);
    if (sentences.length === 0) return text.slice(0, 100);

    // The core is typically the first assertion the text makes
    const first = sentences[0].trim();
    if (first.length > 120) return first.slice(0, 117) + '...';
    return first;
  }

  private extractSupport(text: string, _purpose: string): string {
    const sentences = text.split(/[.!?]/).filter(s => s.trim().length > 0);
    if (sentences.length <= 1) return 'Reinforces the core idea with context or evidence.';
    // Middle sentences = supporting evidence/explanation
    const supportIdx = Math.min(1, sentences.length - 1);
    return sentences[supportIdx].trim();
  }

  private extractTakeaway(text: string, _purpose: string): string {
    const closingHints = ['jadi', 'artinya', 'intinya', 'kesimpulannya', 'pada akhirnya', 'yang perlu diingat', 'so', 'meaning', 'the point is', 'in short', 'ultimately', 'remember'];
    const lower = text.toLowerCase();
    for (const hint of closingHints) {
      const idx = lower.lastIndexOf(hint);
      if (idx >= 0) return text.slice(idx).split(/[.!?]/)[0].trim();
    }
    const sentences = text.split(/[.!?]/).filter(s => s.trim().length > 0);
    if (sentences.length > 1) {
      return sentences[sentences.length - 1].trim();
    }
    return 'Understand and apply the insight from this section.';
  }

  private detectTrigger(lower: string, _purpose: string): string {
    if (/takut|cemas|khawatir|stres|fear|anxious|stress|worry|danger|threat/g.test(lower)) return 'Fear — avoid negative outcome';
    if (/sukses|berhasil|hebat|luar biasa|success|achieve|excel|remarkable|extraordinary/g.test(lower)) return 'Aspiration — desire to achieve';
    if (/rahasia|jarang|tidak banyak|tersembunyi|secret|rare|hidden|unknown|nobody knows/g.test(lower)) return 'Curiosity — gap in knowledge';
    if (/salah|keliru|mitos|kesalahan|wrong|mistake|myth|error|misconception/g.test(lower)) return 'Surprise — correct misconception';
    if (/Anda bisa|kamu bisa|mungkin|bayangkan|you can|imagine|picture this|what if/g.test(lower)) return 'Empowerment — personal agency';
    if (/why|how|what|when|where/gi.test(lower) && lower.split(' ').length < 20) return 'Curiosity — question-driven engagement';
    return 'Curiosity — desire to learn more';
  }

  private extractObjective(_text: string, _purpose: string): string {
    if (_purpose === 'hook') return 'Hook viewer attention within 3 seconds';
    if (_purpose === 'explanation') return 'Understand the mechanism or principle';
    if (_purpose === 'example') return 'See a real-world application';
    if (_purpose === 'insight') return 'Gain a new perspective';
    if (_purpose === 'reveal') return 'Experience a paradigm shift';
    if (_purpose === 'reflection') return 'Internalize the message personally';
    if (_purpose === 'story') return 'Feel an emotional connection to the concept';
    if (_purpose === 'context') return 'Understand the background and why it matters';
    if (_purpose === 'call_to_action') return 'Feel compelled to take action';
    return 'Absorb the key information';
  }

  // ── Step 2: Classify ───────────────────────────────────────────────────────

  private classifyConcept(text: string, purpose: string, _beat?: BeatCreativeDirection): ConceptCategory {
    const lower = text.toLowerCase();
    const scores: { cat: ConceptCategory; score: number }[] = [
      { cat: 'Historical', score: this.countWords(lower, ['sejarah', 'abad', 'era', 'zaman', 'masa lalu', 'dulu', 'tahun', 'dekade', 'peradaban', 'history', 'century', 'era', 'ancient', 'past', 'decade', 'civilization', 'origin', 'evolution', 'timeline']) },
      { cat: 'Business', score: this.countWords(lower, ['bisnis', 'perusahaan', 'pasar', 'modal', 'kompetisi', 'karier', 'kerja', 'klien', 'pelanggan', 'manajemen', 'produk', 'startup', 'business', 'company', 'market', 'capital', 'competition', 'career', 'client', 'customer', 'management', 'product', 'startup', 'revenue', 'profit', 'strategy']) },
      { cat: 'Scientific', score: this.countWords(lower, ['ilmu', 'sains', 'riset', 'studi', 'penelitian', 'data', 'eksperimen', 'teori', 'laboratorium', 'science', 'research', 'study', 'experiment', 'theory', 'lab', 'evidence', 'hypothesis', 'biology', 'chemistry', 'physics', 'neuroscience']) },
      { cat: 'Emotional', score: this.countWords(lower, ['rasa', 'emosi', 'perasaan', 'hati', 'cinta', 'takut', 'marah', 'senang', 'sedih', 'feeling', 'emotion', 'love', 'fear', 'anger', 'happiness', 'sadness', 'joy', 'grief', 'passion', 'heart']) },
      { cat: 'Psychological', score: this.countWords(lower, ['otak', 'pikiran', 'psikologi', 'mental', 'persepsi', 'bawah sadar', 'kognitif', 'perilaku', 'pola pikir', 'brain', 'mind', 'psychology', 'mental', 'perception', 'subconscious', 'cognitive', 'mindset', 'belief', 'thought', 'awareness', 'attention', 'memory']) },
      { cat: 'Physical', score: this.countWords(lower, ['fisik', 'tubuh', 'gerak', 'energi', 'materi', 'ruang', 'waktu', 'gravitasi', 'physical', 'body', 'motion', 'energy', 'matter', 'space', 'time', 'gravity', 'force', 'movement', 'muscle', 'exercise']) },
      { cat: 'Political', score: this.countWords(lower, ['politik', 'negara', 'pemerintah', 'kekuasaan', 'otoritas', 'hukum', 'aturan', 'kebijakan', 'diplomasi', 'aliansi', 'hierarki', 'kontrol', 'dominasi', 'politics', 'government', 'power', 'authority', 'law', 'policy', 'diplomacy', 'alliance', 'hierarchy', 'control', 'dominance', 'state', 'nation']) },
      { cat: 'Economic', score: this.countWords(lower, ['ekonomi', 'uang', 'keuangan', 'pasar', 'investasi', 'modal', 'harga', 'nilai', 'economy', 'money', 'finance', 'investment', 'price', 'value', 'currency', 'trade', 'scarcity', 'supply', 'demand', 'wealth']) },
      { cat: 'Mathematical', score: this.countWords(lower, ['matematika', 'angka', 'rumus', 'statistik', 'probabilitas', 'pola', 'rasio', 'persen', 'math', 'number', 'formula', 'statistic', 'probability', 'pattern', 'ratio', 'percentage', 'equation', 'geometry', 'algorithm', 'frequency']) },
      { cat: 'Philosophical', score: this.countWords(lower, ['filosofi', 'makna', 'hakikat', 'eksistensi', 'moral', 'etika', 'kebenaran', 'philosophy', 'meaning', 'essence', 'existence', 'moral', 'ethics', 'truth', 'purpose', 'reality', 'wisdom', 'nature of', 'why']) },
      { cat: 'Behavioral', score: this.countWords(lower, ['kebiasaan', 'perilaku', 'tindakan', 'respon', 'reaksi', 'rutinitas', 'disiplin', 'konsisten', 'habit', 'behavior', 'action', 'response', 'reaction', 'routine', 'discipline', 'consistent', 'custom', 'ritual', 'practice', 'repeat', 'pattern']) },
    ];
    scores.sort((a, b) => b.score - a.score);
    if (scores[0].score === 0) {
      if (['explanation', 'insight'].includes(purpose)) return 'Psychological';
      if (['story', 'example'].includes(purpose)) return 'Behavioral';
      return 'Philosophical';
    }
    return scores[0].cat;
  }

  private countWords(text: string, keywords: string[]): number {
    return keywords.reduce((sum, kw) => sum + (text.includes(kw) ? 1 : 0), 0);
  }

  // ── Step 3: Directness ─────────────────────────────────────────────────────

  private decideDirectness(category: ConceptCategory, _extraction: ConceptExtraction): DirectnessDecision {
    const directCats: ConceptCategory[] = ['Physical', 'Historical', 'Business', 'Political', 'Economic'];
    if (directCats.includes(category)) {
      return { canShowDirectly: true, reason: `${category} concepts have tangible real-world representations.` };
    }
    const abstractCats: ConceptCategory[] = ['Emotional', 'Psychological', 'Mathematical', 'Philosophical', 'Behavioral', 'Scientific'];
    if (abstractCats.includes(category)) {
      return { canShowDirectly: false, reason: `${category} concepts are abstract — need visual metaphor to make meaning visible.` };
    }
    return { canShowDirectly: true, reason: 'Default to real-world footage.' };
  }

  // ── Step 4: Generate 10 metaphors ──────────────────────────────────────────

  // Forbidden: books, people, office, laptop, magnifying glass, lens

  private generateMetaphors(extraction: ConceptExtraction, category: ConceptCategory): Metaphor[] {
    const core = extraction.coreMessage.toLowerCase();

    const pools: Record<ConceptCategory, Metaphor[]> = {
      Psychological: [
        { label: 'Iceberg', description: 'Conscious mind above water, vast subconscious below — most of what drives us is invisible.' },
        { label: 'Maze', description: 'A winding labyrinth where each turn reveals new paths — the mind navigating through decisions.' },
        { label: 'Garden', description: 'A garden where thoughts are seeds; some bloom, some wither, depending on what you nurture.' },
        { label: 'River Delta', description: 'A river splitting into countless branches — how a single thought cascades into many behaviors.' },
        { label: 'Mirror Hall', description: 'Infinite reflections in a hall of mirrors — self-perception distorted by experience.' },
        { label: 'Hourglass', description: 'Sand flowing grain by grain — how habits accumulate grain by grain into character.' },
        { label: 'Orchestra', description: 'An orchestra where each instrument plays a different part — the harmony or cacophony of the mind.' },
        { label: 'Tide', description: 'The tide pulling in and out — emotional and psychological cycles that ebb and flow beyond control.' },
        { label: 'Spiderweb', description: 'A complex web where touching one strand vibrates through the entire structure of thought.' },
        { label: 'Volcano', description: 'A dormant volcano that erupts unexpectedly — suppressed emotions and thoughts that explode.' },
      ],
      Emotional: [
        { label: 'Weather', description: 'A sky shifting from storm to clear — emotions as weather patterns moving through us.' },
        { label: 'Ocean Wave', description: 'A wave building, cresting, crashing, then receding — the arc of any emotional experience.' },
        { label: 'Fire', description: 'Fire that can warm or destroy — raw emotion as a primal force needing to be contained.' },
        { label: 'Tuning Fork', description: 'A tuning fork vibrating at a specific frequency — how emotions resonate and trigger others.' },
        { label: 'Kaleidoscope', description: 'Patterns shifting with each turn — how feelings rearrange with new perspective.' },
        { label: 'Bridge', description: 'A bridge spanning a chasm — emotion is the connector between experience and meaning.' },
        { label: 'Storm Cloud', description: 'A cloud building pressure before release — emotional tension seeking resolution.' },
        { label: 'Tide Pool', description: 'A tide pool containing its own ecosystem — contained emotions that develop their own world.' },
        { label: 'Echo', description: 'Sound echoing off canyon walls — past emotions reverberating into present moments.' },
        { label: 'Clay', description: 'Wet clay being shaped and reshaped — emotions molded by experience, never permanent.' },
      ],
      Philosophical: [
        { label: 'Mountain', description: 'A mountain viewed from different angles — truth shifts depending on where you stand.' },
        { label: 'Tree', description: 'A tree with roots and branches — every effect has unseen causes and far-reaching consequences.' },
        { label: 'Labyrinth', description: 'A labyrinth with no dead ends — the search for meaning is the journey itself.' },
        { label: 'Infinity Mirror', description: 'Two mirrors facing each other — questions that open into infinite further questions.' },
        { label: 'Clock', description: 'Gears within gears within gears — how systems of thought interlock and drive each other.' },
        { label: 'Ripple', description: 'A single stone sending ripples across a still lake — one idea propagating through everything.' },
        { label: 'Shadow', description: 'A shadow that changes with the light source — perception of truth changes with context.' },
        { label: 'Anchor', description: 'An anchor holding a ship in place — core beliefs that tether us despite changing currents.' },
        { label: 'Prism', description: 'White light splitting into a rainbow — a single truth refracting into many understandings.' },
        { label: 'Compass', description: 'A compass needle always pointing north — moral or philosophical orientation guiding decisions.' },
      ],
      Behavioral: [
        { label: 'Path', description: 'A path worn into grass by repeated footsteps — habits are carved by repetition.' },
        { label: 'River', description: 'A river that carved a canyon over millennia — small daily actions shaping character.' },
        { label: 'Dominoes', description: 'A chain of falling dominoes — how one trigger starts an automatic sequence.' },
        { label: 'Ant Colony', description: 'Ants following pheromone trails — collective behavior emerging from simple rules.' },
        { label: 'Pendulum', description: 'A pendulum swinging between extremes — behavioral oscillation between opposing forces.' },
        { label: 'Snowball', description: 'A snowball rolling downhill gaining mass — how small actions compound into large outcomes.' },
        { label: 'Engine', description: 'A combustion engine with pistons firing — habits as automated mechanical processes.' },
        { label: 'Train Track', description: 'Train tracks determining where the train goes — routines as rails guiding daily life.' },
        { label: 'Coral Reef', description: 'A coral reef built by billions of tiny organisms — character built by micro-decisions.' },
        { label: 'Magnet', description: 'Iron filings aligning to a magnetic field — behavior aligning to invisible incentives.' },
      ],
      Mathematical: [
        { label: 'Constellation', description: 'Stars connected by invisible lines — how data points form patterns when connected.' },
        { label: 'Spiral', description: 'A nautilus shell spiraling outward — growth following a mathematical ratio.' },
        { label: 'Fractal', description: 'A fern frond repeating its shape at every scale — same pattern at macro and micro levels.' },
        { label: 'Weave', description: 'Threads crossing on a loom — how variables interlace to create complex systems.' },
        { label: 'Staircase', description: 'A spiral staircase ascending — incremental progress measured in discrete steps.' },
        { label: 'Scale', description: 'A balance scale tipping — equilibrium and ratio as fundamental forces.' },
        { label: 'Map', description: 'A topographic map with contour lines — abstract data translated into navigable form.' },
        { label: 'Wave', description: 'Sine waves overlapping — multiple frequencies combining into complex patterns.' },
        { label: 'Tower', description: 'A tower built from blocks — each layer depending on the stability of the one below.' },
        { label: 'Network', description: 'Nodes connected by glowing threads — how elements relate through measurable relationships.' },
      ],
      Historical: [
        { label: 'Arch', description: 'A stone arch with each keystone bearing weight — how past events support present structures.' },
        { label: 'Timeline', description: 'A thread winding through time markers — cause and effect stretched across eras.' },
        { label: 'Ruins', description: 'Overgrown ruins telling a silent story — remnants of past systems visible in the present.' },
        { label: 'Tide', description: 'Historical tides rising and falling — patterns of rise and decline repeating across ages.' },
        { label: 'Layers', description: 'Archaeological layers revealing civilizations stacked in time — each era built on the last.' },
        { label: 'Candle', description: 'A candle burning from both ends — the lifespan of ideas, empires, and movements.' },
        { label: 'Seed', description: 'A seed planted in the past, fruiting in the present — historical roots of current reality.' },
        { label: 'Railway', description: 'A railway line with stations — milestones along the journey of progress.' },
        { label: 'Mirror', description: 'A mirror held to the past — how history reflects present choices back at us.' },
        { label: 'Bridge', description: 'A bridge between two cliffs — how past knowledge connects to future possibility.' },
      ],
      Business: [
        { label: 'Chess', description: 'A chess game with pieces in strategic positions — every move has trade-offs and consequences.' },
        { label: 'Engine', description: 'A machine with interconnected gears — how departments and systems drive each other.' },
        { label: 'Garden', description: 'A garden needing pruning, watering, patience — business as an organic growing system.' },
        { label: 'Wave', description: 'Surfing a wave — timing the market and riding momentum without wiping out.' },
        { label: 'Construction', description: 'A building rising floor by floor — ventures built layer by layer on a foundation.' },
        { label: 'Race', description: 'Runners on a track — competition with pacing, positioning, and a final sprint.' },
        { label: 'Web', description: 'A spider web of relationships — how trust, contracts, and value are distributed.' },
        { label: 'Tower', description: 'A tower with a strong base — organizational structure from foundation to peak.' },
        { label: 'Clockwork', description: 'Clockwork mechanisms meshing precisely — operational efficiency at scale.' },
        { label: 'Compass', description: 'A compass pointing through a storm — strategic direction amid chaos.' },
      ],
      Scientific: [
        { label: 'Microscope', description: 'Peering through a microscope — discovering hidden mechanisms invisible to the naked eye.' },
        { label: 'Chain Reaction', description: 'One nucleus splitting, releasing neutrons that split more — exponential propagation.' },
        { label: 'Circuit', description: 'Electricity flowing through a circuit — cause and effect traveling through connected components.' },
        { label: 'Orbit', description: 'Planets orbiting a star — systems held in balance by invisible gravitational forces.' },
        { label: 'Crystal', description: 'Atoms arranging into a crystal lattice — order emerging from molecular chaos.' },
        { label: 'Pulse', description: 'A heartbeat pulse — rhythmic cycles that sustain living systems.' },
        { label: 'Eclipse', description: 'The moon passing between sun and earth — rare alignment revealing hidden relationships.' },
        { label: 'DNA', description: 'A double helix unwinding — information encoded in structure, replicating through generations.' },
        { label: 'Reaction', description: 'Chemicals mixing, bubbling, transforming — elements combining to create something new.' },
        { label: 'Echo', description: 'Sound waves bouncing in a chamber — how effects reverberate through a closed system.' },
      ],
      Political: [
        { label: 'Pyramid', description: 'A pyramid with few at the top, many at the base — hierarchical power structures.' },
        { label: 'Tug of War', description: 'Two teams pulling opposite ends — competing forces vying for control.' },
        { label: 'Stage', description: 'A theater stage with actors in roles — politics as performance with scripted parts.' },
        { label: 'Magnet', description: 'Opposite poles attracting and repelling — alliance and opposition driven by alignment.' },
        { label: 'Ship', description: 'A ship navigating with a crew — governance as collective direction with leadership.' },
        { label: 'Scale', description: 'A justice scale tipping — constant negotiation of competing interests.' },
        { label: 'River', description: 'A river flowing around obstacles — power finding the path of least resistance.' },
        { label: 'Architecture', description: 'A building with pillars and beams — governance systems as structural frameworks.' },
        { label: 'Game Board', description: 'A game board with territories and boundaries — mapped domains of influence.' },
        { label: 'Conductor', description: 'An orchestra conductor coordinating sections — leadership harmonizing diverse forces.' },
      ],
      Economic: [
        { label: 'Pipes', description: 'Water flowing through pipes — resource distribution through a system of channels.' },
        { label: 'Scale', description: 'A balance scale weighing goods — value exchange as equilibrium seeking.' },
        { label: 'Current', description: 'An ocean current moving water across continents — capital flow through global markets.' },
        { label: 'Nest', description: 'A bird building a nest strand by strand — wealth accumulation over time.' },
        { label: 'Pump', description: 'A water pump drawing from a well — liquidity cycling through an economy.' },
        { label: 'Ripple', description: 'A pebble dropped in water — a single economic event sending waves through the system.' },
        { label: 'Web', description: 'A woven net of connections — interdependence of markets and participants.' },
        { label: 'Harvest', description: 'Fields harvested after a growing season — returns on invested labor and capital.' },
        { label: 'Thermostat', description: 'A thermostat regulating temperature — feedback mechanisms for self-correction.' },
        { label: 'Bridge', description: 'A bridge connecting two landmasses — intermediaries that enable trade and exchange.' },
      ],
      Physical: [
        { label: 'Lever', description: 'A lever multiplying force — small input producing large output through mechanical advantage.' },
        { label: 'Pendulum', description: 'A pendulum swinging with predictable rhythm — periodic motion governed by laws.' },
        { label: 'Magnet', description: 'Iron filings tracing magnetic fields — invisible forces made visible through their effects.' },
        { label: 'Chain', description: 'A chain where each link bears load — distributed force through connected elements.' },
        { label: 'Spring', description: 'A spring compressing and releasing — stored energy and its release under tension.' },
        { label: 'Lens', description: 'Light bent through a lens — how perspectives focus and magnify reality.' },
        { label: 'Wave', description: 'Ripples spreading in concentric circles — energy propagating through a medium.' },
        { label: 'Inertia', description: 'A heavy object resisting movement — tendency of systems to stay at rest or in motion.' },
        { label: 'Friction', description: 'Two surfaces grinding against each other — resistance that generates heat and wear.' },
        { label: 'Mirror', description: 'Light reflecting at an equal angle — systems of symmetry and conservation in nature.' },
      ],
    };

    const pool = pools[category] ?? pools.Philosophical;
    const seed = core.length;
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = (seed + i * 7) % (i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled.slice(0, 10);
  }

  // ── Step 5: Score ──────────────────────────────────────────────────────────

  private scoreMetaphor(m: Metaphor): MetaphorScore {
    const label = m.label;
    const len = label.length;
    const vowels = (label.match(/[aeiou]/gi) || []).length;
    const consonants = len - vowels;
    const hasAnimal = /\b(wolf|ant|bird|fish|horse|spider)\b/i.test(label);
    const hasNatural = /\b(mountain|river|ocean|tree|fire|ice|garden|wave|tide|storm|snow|reef|coral|volcano)\b/i.test(label);
    const hasAbstract = /\b(mirror|shadow|echo|time|maze|labyrinth|infinity|spiral|fractal|pulse|ripple)\b/i.test(label);
    const hasMechanical = /\b(engine|clockwork|gear|pump|lever|spring|circuit|train|railway|machine)\b/i.test(label);

    return {
      label,
      visualBeauty: +(hasNatural ? 0.9 : hasAnimal ? 0.85 : hasAbstract ? 0.8 : hasMechanical ? 0.7 : 0.6).toFixed(2),
      easyUnderstanding: +(hasAnimal || hasNatural ? 0.85 : hasAbstract ? 0.65 : hasMechanical ? 0.75 : 0.7).toFixed(2),
      animationPotential: +(hasAnimal || hasNatural || hasMechanical ? 0.85 : hasAbstract ? 0.75 : 0.7).toFixed(2),
      originality: +(hasAbstract || label.length > 7 ? 0.85 : 0.6).toFixed(2),
      emotionalImpact: +(hasNatural || hasAnimal ? 0.85 : hasAbstract ? 0.75 : hasMechanical ? 0.6 : 0.6).toFixed(2),
      retention: +((consonants / Math.max(len, 1)) * 0.6 + 0.3).toFixed(2),
      total: 0,
    };
  }

  // ── Step 6: Pick best ───────────────────────────────────────────────────

  private pickBest(scores: MetaphorScore[]): BestMetaphor {
    for (const s of scores) {
      s.total = +(
        s.visualBeauty + s.easyUnderstanding + s.animationPotential +
        s.originality + s.emotionalImpact + s.retention
      ).toFixed(2);
    }
    scores.sort((a, b) => b.total - a.total);
    const best = scores[0];
    const breakdown = `(B=${best.visualBeauty}, U=${best.easyUnderstanding}, A=${best.animationPotential}, O=${best.originality}, E=${best.emotionalImpact}, R=${best.retention})`;
    return {
      label: best.label,
      totalScore: best.total,
      why: `Highest total score ${best.total} ${breakdown}. ` +
        `Strongest in ${best.visualBeauty >= 0.8 ? 'visual beauty' : ''}${best.easyUnderstanding >= 0.8 ? ', easy understanding' : ''}${best.animationPotential >= 0.8 ? ', animation potential' : ''}. ` +
        `Best balance of clarity and originality for this concept.`,
    };
  }

  // ── Step 7-8: Generate scenes ───────────────────────────────────────────

  private generateScenes(
    _extraction: ConceptExtraction,
    _category: ConceptCategory,
    bestMetaphor: BestMetaphor,
    directness: DirectnessDecision,
    para: ScriptParagraph | null,
    _beat?: BeatCreativeDirection,
    contentCategory?: ContentCategory
  ): CinematicScene[] {
    const scenes = directness.canShowDirectly
      ? this.realWorldScenes(para)
      : this.metaphorScenes(bestMetaphor, para);
    return this.applyCategoryToScenes(scenes, contentCategory);
  }

  /**
   * Saat jatuh ke template fallback (LLM gagal), default-nya generik & buta tipe.
   * Method ini menyelaraskan scene dengan baseline kreatif kategori agar visual
   * tetap cocok dengan tipe topik (gaya, energi, mood warna).
   */
  private applyCategoryToScenes(scenes: CinematicScene[], category?: ContentCategory): CinematicScene[] {
    if (!category || scenes.length === 0) return scenes;
    const styleSet = this.categoryVisualStyleSet(category.creative.visualStyle);
    const mult = this.energyDurationMult(category.creative.energy);
    return scenes.map((s, i) => ({
      ...s,
      visualStyle: styleSet[i % styleSet.length],
      duration: Math.max(2, Math.round(s.duration * mult)),
      composition: s.composition + ` (Mood: ${category.creative.colorMood})`,
    }));
  }

  private categoryVisualStyleSet(style?: string): VisualStyle[] {
    switch (style) {
      case 'cinematic_documentary': return ['Documentary', 'Real Footage', 'Macro', 'Historical'];
      case 'minimalist_2d': return ['Minimal', 'Typography', 'Infographic'];
      case 'kinetic_typography': return ['Typography', 'Infographic', 'Minimal'];
      case 'screen_record_plus_animation': return ['Corporate', 'Infographic', 'Blueprint'];
      case 'mixed_media_news': return ['Archive', 'Street', 'Documentary'];
      case 'cartoon_animation': return ['Sketch', 'Clay', '3D'];
      default: return ['Documentary', 'Macro', 'Real Footage', 'Infographic'];
    }
  }

  private energyDurationMult(energy?: string): number {
    switch (energy) {
      case 'very_high': return 0.8;
      case 'high': return 0.9;
      case 'medium': return 1;
      case 'low': return 1.2;
      default: return 1;
    }
  }

  private realWorldScenes(
    _para: ScriptParagraph | null
  ): CinematicScene[] {
    const styles: VisualStyle[] = ['Documentary', 'Macro', 'Real Footage', 'Infographic', 'Historical'];
    return [
      {
        name: 'Establishing Context',
        purpose: 'Show the real-world setting and scale of the concept.',
        emotion: 'Awe',
        camera: 'Wide establishing shot from elevated position.',
        movement: 'Slow crane down revealing the full scope.',
        lighting: 'Golden hour natural light — warm and welcoming.',
        composition: 'Rule of thirds with the main subject occupying the lower third; leading lines drawing the eye inward.',
        motion: 'Static opening, gentle pan to reveal detail.',
        transition: 'Cross dissolve to next scene.',
        visualStyle: styles[0],
        duration: 8,
        visualConcept: 'office',
      },
      {
        name: 'Detail & Mechanism',
        purpose: 'Zoom into the specific mechanism or process central to the idea.',
        emotion: 'Fascination',
        camera: 'Medium shot, slightly low angle for authority.',
        movement: 'Slow push-in, building focus.',
        lighting: 'Studio three-point — clean, sharp, clinical.',
        composition: 'Center framing with shallow depth of field; subject isolated from background.',
        motion: 'Locked-off, then slow zoom.',
        transition: 'Hard cut.',
        visualStyle: styles[1],
        duration: 6,
        visualConcept: 'laptop',
      },
      {
        name: 'Human Impact',
        purpose: 'Show the real-world consequences or application of the concept.',
        emotion: 'Empathy',
        camera: 'Close-up, eye level.',
        movement: 'Handheld, subtle breathing motion.',
        lighting: 'Soft natural window light — intimate and personal.',
        composition: 'Tight frame on face or hands; background blurred.',
        motion: 'Gentle drift, no abrupt movement.',
        transition: 'Dissolve.',
        visualStyle: styles[2],
        duration: 7,
        visualConcept: 'talking_heads',
      },
      {
        name: 'Systems View',
        purpose: 'Reveal the larger system or pattern the concept operates within.',
        emotion: 'Clarity',
        camera: 'Overhead or aerial view.',
        movement: 'Drone-like smooth tracking.',
        lighting: 'Flat, even, informational — no dramatic shadows.',
        composition: 'Top-down, symmetrical, with clear visual hierarchy.',
        motion: 'Steady track or orbit.',
        transition: 'Wipe to signify systems thinking.',
        visualStyle: styles[3],
        duration: 6,
      },
      {
        name: 'Synthesis',
        purpose: 'Bring together the context, mechanism, and impact into one coherent frame.',
        emotion: 'Resolution',
        camera: 'Pull back from close detail to wide context.',
        movement: 'Slow dolly out, revealing the full picture.',
        lighting: 'Gradual brightening — from focused spotlight to full ambient.',
        composition: 'Dynamic — starts tight and expands; elements re-frame into a balanced whole.',
        motion: 'Continuous slow pull-out.',
        transition: 'Fade to white (signifying completion of thought).',
        visualStyle: styles[4],
        duration: 8,
      },
    ];
  }

  private metaphorScenes(
    best: BestMetaphor,
    _para: ScriptParagraph | null
  ): CinematicScene[] {
    const metaphor = best.label;
    const metaLow = metaphor.toLowerCase();

    const styleMap: Record<string, VisualStyle> = {
      iceberg: '3D', maze: 'Minimal', garden: 'Paper Cut', river: 'Sketch',
      mirror: 'Typography', hourglass: 'Stop Motion', orchestra: 'Magazine',
      tide: 'Physics', spiderweb: 'Blueprint', volcano: '3D',
      weather: 'Paper Cut', ocean: 'Physics', fire: 'Physics',
      tuning: 'Minimal', kaleidoscope: 'AI Video', bridge: 'Documentary',
      storm: 'Physics', clay: 'Stop Motion',
      mountain: 'Documentary', tree: 'Sketch', labyrinth: 'Minimal',
      infinity: 'AI Video', clock: 'Stop Motion', ripple: 'Physics',
      shadow: 'Typography', anchor: 'Sketch', prism: 'AI Video',
      compass: 'Blueprint',
      path: 'Whiteboard', domino: 'Stop Motion', ant: 'Macro',
      pendulum: 'Physics', snowball: '3D', engine: 'Blueprint',
      train: 'Stop Motion', coral: 'Macro', magnet: 'Physics',
      constellation: 'AI Video', spiral: '3D', fractal: 'AI Video',
      weave: 'Paper Cut', staircase: 'Minimal', scale: 'Infographic',
      map: 'Infographic', wave: 'Physics', tower: '3D', network: 'Blueprint',
      arch: 'Historical', timeline: 'Infographic', ruins: 'Historical',
      layers: 'Paper Cut', candle: 'Stop Motion', seed: 'Paper Cut',
      railway: 'Historical',
      chess: 'Minimal',
      construction: 'Stop Motion', race: 'Documentary', web: 'Blueprint',
      clockwork: 'Stop Motion',
      microscope: 'Macro', chain: 'Physics', circuit: 'Blueprint',
      orbit: 'AI Video', crystal: '3D', pulse: 'Physics', eclipse: 'AI Video',
      dna: '3D', reaction: 'Physics',
      pyramid: '3D', tug: 'Physics', stage: 'Documentary',
      ship: '3D', architecture: 'Blueprint', game: 'Minimal',
      conductor: 'Magazine',
      pipes: 'Blueprint', current: 'Physics', nest: 'Paper Cut',
      pump: 'Blueprint', harvest: 'Paper Cut', thermostat: 'Infographic',
      lever: 'Physics', spring: 'Physics', inertia: 'Physics',
      friction: 'Physics',
      delta: 'Sketch',
    };

    const baseStyle = styleMap[metaLow] ?? 'Minimal';

    const styleWheel: VisualStyle[] = [
      'Minimal', 'Typography', 'Paper Cut', 'Blueprint', 'Infographic',
      '3D', 'Stop Motion', 'AI Video', 'Sketch', 'Physics',
    ];
    const baseIdx = styleWheel.indexOf(baseStyle);
    const start = baseIdx >= 0 ? baseIdx : 0;
    const sceneStyles: VisualStyle[] = [0,1,2,3,4].map(j => styleWheel[(start + j) % styleWheel.length]);

    return [
      {
        name: `Metaphor Introduction — ${metaphor}`,
        purpose: 'Introduce the visual metaphor that will carry the abstract meaning.',
        emotion: 'Curiosity',
        camera: 'Slow reveal — start out of focus or partially obscured, then clarify.',
        movement: 'Rack focus from abstract blur to sharp metaphor.',
        lighting: 'Low key with motivated light source highlighting the metaphor key feature.',
        composition: 'Center the metaphor with negative space around it; draw all attention to the object.',
        motion: 'Still opening, then micro-movement to suggest life.',
        transition: 'Fade in from black.',
        visualStyle: sceneStyles[0],
        duration: 6,
      },
      {
        name: `Metaphor in Action — ${metaphor}`,
        purpose: `Show the metaphor evolving or in motion — embody the concept through the metaphor behavior.`,
        emotion: 'Understanding',
        camera: 'Medium shot tracking the metaphor as it transforms or interacts.',
        movement: 'Smooth track or orbit around the metaphor to reveal dimensionality.',
        lighting: 'Dynamic lighting that changes as the metaphor activates — dark to illuminated.',
        composition: 'Action-reaction framing: show cause and effect within the metaphor.',
        motion: 'Fluid, continuous — the metaphor should feel alive and responsive.',
        transition: 'Hard cut from intro for energy.',
        visualStyle: sceneStyles[1],
        duration: 7,
      },
      {
        name: `Concept Overlay — ${metaphor}`,
        purpose: 'Overlay the abstract concept onto the metaphor — connect the visual to the meaning explicitly.',
        emotion: 'Revelation',
        camera: 'Close-up on the metaphor most important detail, then pull back to reveal concept annotation.',
        movement: 'Slow pull-out while typography fades in.',
        lighting: 'Spotlight on the detail; ambient rises as context is revealed.',
        composition: 'Layered — metaphor in foreground, text annotation in background layer.',
        motion: 'Simultaneous: metaphor moves slowly while text animates on.',
        transition: 'Dissolve to layer text.',
        visualStyle: sceneStyles[2],
        duration: 8,
      },
      {
        name: `Audience Mirror — ${metaphor}`,
        purpose: 'Bridge the metaphor to the viewer personal experience.',
        emotion: 'Empowerment',
        camera: 'First-person POV or mirror reflection — put the viewer inside the metaphor.',
        movement: 'Slow push-in, becoming intimate.',
        lighting: 'Rim light creating separation; warm fill on the side facing the viewer.',
        composition: 'Split frame or overlaid — metaphor on one side, human element on the other.',
        motion: 'Gentle, breathing — not mechanical.',
        transition: 'Dissolve through white.',
        visualStyle: sceneStyles[3],
        duration: 6,
      },
      {
        name: 'Resolution — Synthesis',
        purpose: 'Merge metaphor and meaning into a single resonant image the viewer will remember.',
        emotion: 'Inspiration',
        camera: 'Wide, full view — the metaphor now exists in a larger meaningful context.',
        movement: 'Slow drift or gentle orbit — calm, resolved.',
        lighting: 'Full, warm, golden — the metaphor is fully illuminated, no shadows.',
        composition: 'Balanced, harmonious — all elements find their place in the frame.',
        motion: 'Minimal to no motion; let the image breathe.',
        transition: 'Fade to black.',
        visualStyle: sceneStyles[4],
        duration: 8,
      },
    ];
  }

  // ── Concurrency helpers ───────────────────────────────────────────────

  private async runConcurrent<T, R>(
    items: T[],
    fn: (item: T) => Promise<R>
  ): Promise<R[]> {
    const results: R[] = [];
    const queue = [...items];
    const running: Promise<void>[] = [];

    const next = (): Promise<void> => {
      if (queue.length === 0) return Promise.resolve();
      const index = items.length - queue.length;
      const item = queue.shift()!;
      const task = fn(item).then((r) => { results[index] = r; });
      running.push(task);
      return task.then(() => {
        const i = running.indexOf(task);
        if (i >= 0) running.splice(i, 1);
        return next();
      });
    };

    const workers = Array.from({ length: Math.min(CONCURRENCY_LIMIT, items.length) }, () =>
      next()
    );
    await Promise.all(workers);
    await Promise.all(running);
    return results;
  }

  private async withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`LLM call timed out after ${ms}ms`)), ms);
    });
    try {
      const result = await Promise.race([promise, timeout]);
      return result;
    } finally {
      clearTimeout(timer);
    }
  }

  // ── Shot Progression Enhancement ──────────────────────────────────────
  // Expands a single CinematicScene into multiple shots forming a visual arc

  private expandShots(scene: CinematicScene, sceneIndex: number): CinematicScene[] {
    const arcs: { name: string; purpose: string; camera: string; movement: string; duration: number }[][] = [
      // Arc A: establishing → detail → reveal → impact
      [
        { name: `Establish ${scene.name}`, purpose: 'Set context and scale', camera: `Wide ${scene.camera}`, movement: 'Slow push in', duration: Math.max(2, Math.round(scene.duration * 0.25)) },
        { name: `Detail ${scene.name}`, purpose: 'Focus on key element', camera: `Medium close-up`, movement: 'Static, slight pan', duration: Math.max(2, Math.round(scene.duration * 0.3)) },
        { name: `Reveal ${scene.name}`, purpose: 'Show transformation or insight', camera: `Low angle ${scene.camera}`, movement: 'Dolly in', duration: Math.max(2, Math.round(scene.duration * 0.25)) },
        { name: `Impact ${scene.name}`, purpose: 'Emotional resonance', camera: `Close-up detail`, movement: 'Slow orbit', duration: Math.max(2, Math.round(scene.duration * 0.2)) },
      ],
      // Arc B: question → explore → discover → resolve
      [
        { name: `Question ${scene.name}`, purpose: 'Pose the narrative question', camera: `Overhead shot`, movement: 'Crane down', duration: Math.max(2, Math.round(scene.duration * 0.2)) },
        { name: `Explore ${scene.name}`, purpose: 'Explore the concept visually', camera: `Tracking shot`, movement: 'Dolly track', duration: Math.max(2, Math.round(scene.duration * 0.3)) },
        { name: `Discover ${scene.name}`, purpose: 'Key discovery moment', camera: `Extreme close-up`, movement: 'Rack focus', duration: Math.max(2, Math.round(scene.duration * 0.25)) },
        { name: `Resolve ${scene.name}`, purpose: 'Satisfying conclusion', camera: `Medium wide`, movement: 'Slow pull out', duration: Math.max(2, Math.round(scene.duration * 0.25)) },
      ],
      // Arc C: tension → build → climax → release
      [
        { name: `Tension ${scene.name}`, purpose: 'Create unease or curiosity', camera: `Dutch angle`, movement: 'Handheld', duration: Math.max(2, Math.round(scene.duration * 0.2)) },
        { name: `Build ${scene.name}`, purpose: 'Escalate stakes', camera: `Low angle push`, movement: 'Dolly in fast', duration: Math.max(2, Math.round(scene.duration * 0.3)) },
        { name: `Climax ${scene.name}`, purpose: 'Peak emotional moment', camera: `Close-up`, movement: 'Snap zoom', duration: Math.max(2, Math.round(scene.duration * 0.3)) },
        { name: `Release ${scene.name}`, purpose: 'Let the moment breathe', camera: `Wide`, movement: 'Slow pan', duration: Math.max(2, Math.round(scene.duration * 0.2)) },
      ],
    ];
    const arc = arcs[sceneIndex % arcs.length];
    const totalArcDur = arc.reduce((s, a) => s + a.duration, 0);
    const scale = scene.duration / totalArcDur;
    return arc.map((a) => ({
      name: a.name,
      purpose: a.purpose,
      emotion: scene.emotion,
      camera: a.camera,
      movement: a.movement,
      lighting: scene.lighting,
      composition: scene.composition,
      motion: scene.motion,
      transition: (a === arc[arc.length - 1]) ? scene.transition : 'match_cut',
      visualStyle: scene.visualStyle,
      duration: Math.round(a.duration * scale),
      visualConcept: scene.visualConcept,
    }));
  }

  // ── Transition Choreography ────────────────────────────────────────────

  private addTransitionsToExpandedShots(
    expandedScenes: CinematicScene[],
    _sceneIndex: number,
    prevVisualConcept?: string
  ): CinematicScene[] {
    const transitionMap: string[] = ['match_cut', 'morph', 'wipe_left', 'swipe', 'zoom_blur', 'fade_through_white'];
    const matchMap: Record<string, string> = {};

    // Assign transitions based on visual concept transitions
    for (let i = 0; i < expandedScenes.length; i++) {
      const sc = expandedScenes[i];
      if (i < expandedScenes.length - 1) {
        const prevConcept = i > 0 ? expandedScenes[i - 1].visualConcept : prevVisualConcept;
        const nextConcept = expandedScenes[i + 1]?.visualConcept;
        if (prevConcept && nextConcept && prevConcept === nextConcept) {
          sc.transition = 'morph';
        } else if (sc.emotion === 'surprise' || sc.emotion === 'tension') {
          sc.transition = transitionMap[(i * 3 + 1) % transitionMap.length];
        } else if (sc.purpose.includes('Reveal') || sc.purpose.includes('Impact') || sc.purpose.includes('Climax')) {
          sc.transition = 'zoom_blur';
        } else if (sc.purpose.includes('Release') || sc.purpose.includes('Resolve')) {
          sc.transition = 'fade_through_white';
        } else {
          sc.transition = 'match_cut';
        }
      }
      // Store in map for tracking
      matchMap[sc.name] = sc.transition;
    }
    return expandedScenes;
  }

  // ── Self-Critique (Step 9) ─────────────────────────────────────────────

  private critiqueVisualPlan(plan: VisualPlanOutput): { notes: string[]; improvedPlan: VisualPlanOutput } {
    const notes: string[] = [];
    const scenes = plan.scenes;

    // Check 1: Consecutive same shot type (via camera description heuristic)
    for (let i = 1; i < scenes.length; i++) {
      const prev = scenes[i - 1].camera;
      const curr = scenes[i].camera;
      const prevType = prev.includes('Wide') || prev.includes('Establish') ? 'wide'
        : prev.includes('Close') ? 'close'
        : prev.includes('Medium') ? 'medium'
        : prev.includes('Overhead') || prev.includes('low angle') || prev.includes('Dutch') ? 'angle' : 'other';
      const currType = curr.includes('Wide') || curr.includes('Establish') ? 'wide'
        : curr.includes('Close') ? 'close'
        : curr.includes('Medium') ? 'medium'
        : curr.includes('Overhead') || curr.includes('low angle') || curr.includes('Dutch') ? 'angle' : 'other';
      if (prevType === currType && prevType !== 'other') {
        notes.push(`Adjacent scenes ${i} & ${i+1} share same shot type "${prevType}". Consider varying camera angle/shot.`);
      }
    }

    // Check 2: Consecutive same visual style
    for (let i = 1; i < scenes.length; i++) {
      if (scenes[i].visualStyle === scenes[i - 1].visualStyle) {
        notes.push(`Consecutive scenes ${i+1} & ${i} both use ${scenes[i].visualStyle}. Vary style for visual diversity.`);
      }
    }

    // Check 3: Every 3 scenes should contain a close-up
    for (let g = 0; g < scenes.length; g += 3) {
      const group = scenes.slice(g, Math.min(g + 3, scenes.length));
      const hasCloseUp = group.some(s => s.camera.includes('Close') || s.camera.includes('detail'));
      if (!hasCloseUp) {
        notes.push(`Scenes ${g+1}-${Math.min(g+3, scenes.length)} lack a close-up shot. Add detail shot for intimacy.`);
      }
    }

    // Check 4: Emotional variety — no 3 consecutive same emotion
    for (let i = 2; i < scenes.length; i++) {
      if (scenes[i].emotion === scenes[i-1].emotion && scenes[i].emotion === scenes[i-2].emotion) {
        notes.push(`Emotion "${scenes[i].emotion}" repeats 3x consecutively (scenes ${i-1}-${i+1}). Add emotional variation.`);
      }
    }

    // Check 5: Visual climax exists
    const climaxScenes = scenes.filter(s =>
      s.purpose.includes('Reveal') || s.purpose.includes('Impact') ||
      s.purpose.includes('Climax') || s.purpose.includes('Discovery')
    );
    if (climaxScenes.length < Math.max(1, Math.floor(scenes.length / 4))) {
      notes.push(`Only ${climaxScenes.length} climax/reveal scenes in ${scenes.length} total. Every 4th scene should be a visual peak.`);
    }

    return { notes, improvedPlan: plan };
  }

  // ── Persistence ─────────────────────────────────────────────────────────

  private async saveOutput(output: VisualPlanOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'visual_plan.json'), JSON.stringify(output, null, 2));
  }
}