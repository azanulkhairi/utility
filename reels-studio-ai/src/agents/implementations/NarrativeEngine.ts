import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { ScriptOutput, ScriptParagraph } from './ScriptAgent';
import { ILLMClient } from '../../infrastructure/llm/ILLMClient';
import { OllamaClient } from '../../infrastructure/llm/OllamaClient';
import * as fs from 'fs';
import * as path from 'path';

export interface NarrativeInput {
  script: ScriptOutput;
  structureType?: 'three_act' | 'hero_journey' | 'problem_solution' | 'educational_flow' | 'freytag';
}

export type BeatType =
  | 'Hook'
  | 'Question'
  | 'Problem'
  | 'Conflict'
  | 'Explanation'
  | 'Example'
  | 'Evidence'
  | 'Metaphor'
  | 'Story'
  | 'Insight'
  | 'Reflection'
  | 'Reveal'
  | 'CTA';

export interface StoryBeat {
  id: string;
  sourceParagraphId: string;
  type: BeatType;
  order: number;
  description: string;
  emotionalIntensity: number;
  pacing: 'slow' | 'medium' | 'fast';
  pacingRationale: string;
  estimatedDuration?: number;
  confidence: number;
}

export interface EmotionalArcPoint {
  position: number;
  emotion: string;
  intensity: number;
  description: string;
}

export interface NarrativeMetadata {
  agentId: string;
  agentVersion: string;
  generatedAt: number;
  processingTimeMs: number;
  librariesReferenced: string[];
  scriptWordCount: number;
  beatCount: number;
}

export interface NarrativeOutput {
  structureType: string;
  title: string;
  beats: StoryBeat[];
  emotionalArc: EmotionalArcPoint[];
  metadata: NarrativeMetadata;
}

export class NarrativeEngine extends BaseAgent {
  readonly id = 'narrative-engine';
  readonly name = 'Narrative Beat Designer';
  readonly version = '2.0.0';
  readonly description = 'Transforms script paragraphs into story beats with pacing and emotional intensity estimates';
  readonly capabilities = ['narrative_analysis', 'beat_design', 'emotional_arc', 'pacing_design'];

  private outputDir = 'output';
  private llmClient: ILLMClient | null = null;

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    this.llmClient = new OllamaClient();
    return result;
  }

  public async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    const startTime = Date.now();
    this.setStatus('busy');

    try {
      const narrativeInput = input as unknown as NarrativeInput;

      if (!narrativeInput.script) {
        return Result.fail(new Error('NarrativeEngine: script data is required'));
      }

      const narrative = await this.buildNarrative(narrativeInput);
      narrative.metadata.processingTimeMs = Date.now() - startTime;

      await this.saveOutput(narrative, correlationId);

      this.setStatus('ready');
      return Result.ok(narrative as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }

  private async buildNarrative(input: NarrativeInput): Promise<NarrativeOutput> {
    const script = input.script;
    const structureType = input.structureType || this.selectOptimalStructure(script);

    const beats = await this.buildBeats(script);
    const emotionalArc = this.buildEmotionalArc(beats);
    return {
      structureType,
      title: script.title,
      beats,
      emotionalArc,
      metadata: {
        agentId: this.id,
        agentVersion: this.version,
        generatedAt: Date.now(),
        processingTimeMs: 0,
        librariesReferenced: ['pace_library', 'emotion_library'],
        scriptWordCount: script.wordCount,
        beatCount: beats.length,
      },
    };
  }

  private selectOptimalStructure(script: ScriptOutput): string {
    const tone = script.tone;
    if (tone === 'educational' || tone === 'informative') return 'educational_flow';
    if (tone === 'inspirational' || tone === 'emotional') return 'hero_journey';
    return 'three_act';
  }

  // ── Beat mapping from script paragraphs ────────────────────────────────────

  private async buildBeats(script: ScriptOutput): Promise<StoryBeat[]> {
    const paragraphs: ScriptParagraph[] = script.paragraphs && script.paragraphs.length > 0
      ? script.paragraphs
      : [];

    // Try LLM first
    try {
      const llmBeats = await this.generateBeatsViaLLM(script);
      if (llmBeats && llmBeats.length >= paragraphs.length) return llmBeats;
    } catch (e) {
      console.warn(`[NarrativeEngine] LLM beat generation failed: ${e}, falling back`);
    }

    // FALLBACK: template-driven beat generation
    const beats: StoryBeat[] = [];
    let order = 0;
    let id = 0;

    const mapPurposeToBeats = (para: ScriptParagraph): BeatType[] => {
      const byPurpose: Record<string, BeatType[]> = {
        question: ['Question', 'Hook'], explanation: ['Explanation', 'Evidence'],
        example: ['Example'], story: ['Story', 'Metaphor'],
        insight: ['Insight', 'Evidence'], reveal: ['Reveal', 'Conflict'],
        reflection: ['Reflection', 'CTA'],
      };
      return (byPurpose[para.purpose] || ['Explanation']).filter((v, i, a) => a.indexOf(v) === i);
    };

    for (const para of paragraphs) {
      for (const bt of mapPurposeToBeats(para)) {
        const p = paragraphs.indexOf(para);
        const progress = paragraphs.length > 1 ? p / (paragraphs.length - 1) : 0.5;
        const emotionBase: Record<string, number> = {
          curiosity: 55, intrigue: 60, analytical: 50, empathy: 65, engagement: 70,
          surprise: 85, authority: 62, inspiration: 75, empowerment: 72, determination: 80,
        };
        let intensity = emotionBase[para.emotion] ?? 60;
        if (bt === 'Reveal' || bt === 'Conflict') intensity = Math.min(100, intensity + 15);
        if (bt === 'Hook') intensity = Math.max(intensity, 75);
        if (bt === 'CTA') intensity = Math.max(40, intensity - 10);
        intensity = Math.max(20, Math.min(100, intensity + Math.round((progress - 0.5) * 20)));

        const d = para.estimated_duration;
        let pacing: 'slow' | 'medium' | 'fast' = 'medium';
        if (d >= 18 || bt === 'Reflection' || bt === 'Insight') pacing = 'slow';
        else if (d <= 14 || bt === 'Question' || bt === 'Hook') pacing = 'fast';

        const snippet = para.voice_text.length > 90 ? para.voice_text.slice(0, 87) + '...' : para.voice_text;
        beats.push({
          id: `beat_${++id}`, sourceParagraphId: para.id, type: bt, order: ++order,
          description: `[${bt}] ${snippet}`, emotionalIntensity: intensity, pacing,
          pacingRationale: `Paragraph '${para.purpose}' with ${d}s — ${pacing} pacing`,
          estimatedDuration: para.estimated_duration, confidence: 0.85,
        });
      }
    }

    return beats;
  }

  private async withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`LLM call timed out after ${ms}ms`)), ms);
    });
    try {
      return await Promise.race([promise, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async generateBeatsViaLLM(script: ScriptOutput): Promise<StoryBeat[] | null> {
    if (!this.llmClient) return null;

    const fullText = script.paragraphs.map(p => p.voice_text).join('\n---\n').slice(0, 5000);
    const beatTypes = ['Hook', 'Question', 'Problem', 'Conflict', 'Explanation', 'Example', 'Evidence', 'Metaphor', 'Story', 'Insight', 'Reflection', 'Reveal', 'CTA'];

    const prompt = `You are a narrative designer. Analyze this script and create story beats. Each paragraph becomes 1-2 beats mapping to narrative functions.

Script paragraphs:
${fullText}

Output JSON array of objects:
[
  {
    "paragraphId": "p_1",
    "type": "Hook",
    "description": "brief description of what this beat does",
    "emotionalIntensity": 75,
    "pacing": "fast"
  }
]

Beat types: ${beatTypes.join(', ')}
emotionalIntensity: 20-100 (higher = more intense)
pacing: "slow" | "medium" | "fast"

Rules:
- Hook and Question beats should be fast and high intensity
- Explanation/Evidence should be medium
- Reflection should be slow
- Reveal should be the highest intensity
- Emotional arc should build toward a climax around 70-80% through`;

    const response = await this.withTimeout(
      this.llmClient.complete({
      model: 'gemma3:12b',
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: `Generate beats for this script about "${script.title}".` },
      ],
      temperature: 0.7,
      maxTokens: 4096,
      }),
      90000,
    );

    const parsed = this.safeParseBeatJSON(response.content);
    if (!parsed || !Array.isArray(parsed)) return null;

    const paraDuration = new Map<string, number>();
    for (const p of script.paragraphs) {
      paraDuration.set(p.id, p.estimated_duration);
    }

    let order = 0;
    return parsed
      .filter((b: any) => b.type && beatTypes.includes(b.type))
      .map((b: any) => ({
        id: `beat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sourceParagraphId: b.paragraphId || 'p_1',
        type: b.type as BeatType,
        order: ++order,
        description: b.description || `${b.type} beat`,
        emotionalIntensity: Math.max(20, Math.min(100, Number(b.emotionalIntensity) || 60)),
        pacing: (['slow', 'medium', 'fast'].includes(b.pacing) ? b.pacing : 'medium') as 'slow' | 'medium' | 'fast',
        pacingRationale: `LLM-assigned ${b.pacing} pacing for ${b.type} beat`,
        estimatedDuration: paraDuration.get(b.paragraphId) || 12,
        confidence: 0.7,
      }));
  }

  private safeParseBeatJSON(text: string): any[] | null {
    try {
      const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*$/gm, '').trim();
      return JSON.parse(cleaned);
    } catch {
      try {
        const start = text.indexOf('[');
        const end = text.lastIndexOf(']');
        if (start !== -1 && end > start) {
          return JSON.parse(text.slice(start, end + 1));
        }
      } catch {}
      return null;
    }
  }

  private buildEmotionalArc(beats: StoryBeat[]): EmotionalArcPoint[] {
    if (beats.length === 0) {
      return [{ position: 0, emotion: 'curiosity', intensity: 60, description: 'No beats available' }];
    }

    const arc: EmotionalArcPoint[] = [];
    const step = 100 / Math.max(1, beats.length);
    beats.forEach((b, i) => {
      arc.push({
        position: Math.round(i * step),
        emotion: b.type.toLowerCase(),
        intensity: b.emotionalIntensity,
        description: `Beat ${b.order}: ${b.type} — intensity ${b.emotionalIntensity}, pacing ${b.pacing}`,
      });
    });
    arc.push({
      position: 100,
      emotion: 'fulfillment',
      intensity: Math.max(...beats.map((b) => b.emotionalIntensity)),
      description: 'Conclusion provides emotional satisfaction and closure',
    });
    return arc;
  }

  private async saveOutput(output: NarrativeOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'story.json'), JSON.stringify(output, null, 2));
  }
}
