import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { ScriptOutput, ScriptParagraph } from './ScriptAgent';
import { ILLMClient } from '../../infrastructure/llm/ILLMClient';
import { buildLLMChain } from '../../infrastructure/llm/llmChain';
import { getCategory } from '../categories/types';
import * as fs from 'fs';
import * as path from 'path';

const LLM_TIMEOUT_MS = 120000;

export interface NarrativeInput {
  script: ScriptOutput;
  structureType?: 'three_act' | 'hero_journey' | 'problem_solution' | 'educational_flow' | 'freytag';
  /** Kategori konten terdeteksi/eksplisit — menentukan struktur narasi default. */
  contentCategory?: string;
}

export type BeatType =
  | 'Hook'
  | 'Question'
  | 'Problem'
  | 'Conflict'
  | 'Tension'
  | 'Explanation'
  | 'Example'
  | 'Evidence'
  | 'Fact'
  | 'Context'
  | 'Metaphor'
  | 'Analogy'
  | 'Story'
  | 'Insight'
  | 'Synthesis'
  | 'Reflection'
  | 'Reveal'
  | 'Twist'
  | 'Climax'
  | 'Conclusion'
  | 'Challenge'
  | 'Call'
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
  /** Chain LLM ber-backup: openrouter(free) -> gemini -> openrouter(paid) -> groq -> ollama. */
  private llmClients: ILLMClient[] = [];

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    this.llmClients = buildLLMChain({
      ollamaBaseUrl: String(context.config['ollamaBaseUrl'] || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'),
      ollamaModel: String(context.config['ollamaModel'] || process.env.OLLAMA_MODEL || 'qwen3:14b'),
    });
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
    const structureType = input.structureType || this.selectOptimalStructure(script, input.contentCategory);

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

  private selectOptimalStructure(script: ScriptOutput, contentCategory?: string): string {
    if (contentCategory) {
      return getCategory(contentCategory).script.defaultStructure;
    }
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

    // FALLBACK: narrative-aware beat generation
    const beats: StoryBeat[] = [];
    let order = 0;
    let id = 0;

    const total = paragraphs.length;
    const lastBeatType = { current: '' as string };

    const getBeatType = (para: ScriptParagraph, idx: number): BeatType => {
      // Direct purpose mapping with contextual overrides
      const purposeMap: Record<string, BeatType> = {
        hook: 'Hook',
        conflict: 'Conflict',
        question: 'Question',
        evidence: 'Evidence',
        twist: 'Reveal',
        example: 'Example',
        insight: 'Insight',
        challenge: 'Challenge',
        cta: 'CTA',
      };

      let beat = purposeMap[para.purpose] || 'Explanation';

      // Narrative arc shaping: ensure variety and avoid adjacent repeats
      if (beat === lastBeatType.current) {
        const alternates: Record<string, BeatType[]> = {
          Hook: ['Question', 'Conflict'],
          Question: ['Hook', 'Problem'],
          Conflict: ['Problem', 'Tension'],
          Evidence: ['Explanation', 'Fact'],
          Explanation: ['Evidence', 'Context'],
          Example: ['Story', 'Analogy'],
          Story: ['Example', 'Metaphor'],
          Insight: ['Reflection', 'Synthesis'],
          Reflection: ['Insight', 'Question'],
          Reveal: ['Twist', 'Climax'],
          CTA: ['Conclusion', 'Call'],
        };
        const alts = alternates[beat] || ['Explanation'];
        beat = alts[idx % alts.length];
      }

      lastBeatType.current = beat;
      return beat as BeatType;
    };

    const getIntensity = (para: ScriptParagraph, idx: number): number => {
      const progress = total > 1 ? idx / (total - 1) : 0.5;

      // Three-act intensity curve: low start → build → peak → resolution
      let curveBase: number;
      if (progress < 0.15) {
        curveBase = 60 + (progress / 0.15) * 15; // 60 → 75 (hook ramp)
      } else if (progress < 0.5) {
        curveBase = 55 + (progress - 0.15) / 0.35 * 20; // 55 → 75 (build)
      } else if (progress < 0.75) {
        curveBase = 65 + (progress - 0.5) / 0.25 * 25; // 65 → 90 (climax build)
      } else if (progress < 0.9) {
        curveBase = 85 - (progress - 0.75) / 0.15 * 15; // 85 → 70 (resolution)
      } else {
        curveBase = 65 - (progress - 0.9) / 0.1 * 15; // 65 → 50 (landing)
      }

      // Emotion modifier
      const emotionMod: Record<string, number> = {
        curiosity: 5, tension: 20, wonder: 0, clarity: -5, surprise: 20,
        hope: 10, empowerment: 5, determination: 10, inspiration: 5,
        revelation: 25, shock: 30, calm: -15, reflection: -10,
        urgency: 20, fear: 25, analytical: -10, authority: 0,
      };
      const mod = emotionMod[para.emotion] ?? 0;

      return Math.max(20, Math.min(100, curveBase + mod));
    };

    const getPacing = (para: ScriptParagraph, idx: number): 'slow' | 'medium' | 'fast' => {
      const progress = total > 1 ? idx / (total - 1) : 0.5;
      const d = para.estimated_duration;

      // Pacing varies by narrative position
      if (progress < 0.1) return 'fast'; // hook — grab attention
      if (progress < 0.25) return 'medium'; // context setting
      if (progress >= 0.6 && progress < 0.75) return 'fast'; // climax build
      if (progress >= 0.9) return 'slow'; // resolution — let it breathe

      // Duration-based adjustment
      if (d >= 22) return 'slow';
      if (d <= 12) return 'fast';
      return 'medium';
    };

    for (let idx = 0; idx < paragraphs.length; idx++) {
      const para = paragraphs[idx];
      const bt = getBeatType(para, idx);
      const intensity = getIntensity(para, idx);
      const pacing = getPacing(para, idx);

      const snippet = para.voice_text.length > 90 ? para.voice_text.slice(0, 87) + '...' : para.voice_text;
      beats.push({
        id: `beat_${++id}`,
        sourceParagraphId: para.id,
        type: bt,
        order: ++order,
        description: `[${bt}/${para.purpose}] ${snippet}`,
        emotionalIntensity: intensity,
        pacing,
        pacingRationale: `Position ${(idx / Math.max(1, total) * 100).toFixed(0)}% — ${pacing} pacing (${para.emotion}, ${para.estimated_duration}s)`,
        estimatedDuration: para.estimated_duration,
        confidence: 0.85,
      });
    }

    return beats;
  }

  private async generateBeatsViaLLM(script: ScriptOutput): Promise<StoryBeat[] | null> {
    if (this.llmClients.length === 0) return null;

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

    const content = await this.callLLM(
      prompt,
      `Generate beats for this script about "${script.title}".`,
      0.7,
      4096,
    );

    const parsed = this.safeParseBeatJSON(content);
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
        console.warn(`[NarrativeEngine] LLM call failed, trying next client: ${lastError.message}`);
      }
    }
    throw lastError || new Error('All LLM clients failed');
  }

  private async withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`LLM call timed out after ${ms}ms`)), ms);
    });
    try {
      return await Promise.race([promise, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private buildEmotionalArc(beats: StoryBeat[]): EmotionalArcPoint[] {
    if (beats.length === 0) {
      return [{ position: 0, emotion: 'curiosity', intensity: 60, description: 'No beats available' }];
    }

    const arc: EmotionalArcPoint[] = [];

    // Designated emotional peaks at 20%, 55%, and 80% of the video
    const peakPositions = [20, 55, 80];
    const peakEmotions = ['surprise', 'tension', 'revelation'];

    for (const beat of beats) {
      const position = Math.round((beat.order / Math.max(1, beats.length)) * 100);

      // Map beat type to richer emotional label
      const emotionMap: Record<string, string> = {
        Hook: 'curiosity', Question: 'wonder', Problem: 'concern',
        Conflict: 'tension', Explanation: 'clarity', Evidence: 'analytical',
        Example: 'relatability', Metaphor: 'insight', Story: 'empathy',
        Insight: 'empowerment', Reflection: 'contemplation', Reveal: 'surprise',
        Challenge: 'determination', CTA: 'inspiration', Tension: 'suspense',
        Twist: 'shock', Climax: 'awe', Synthesis: 'understanding',
        Conclusion: 'satisfaction', Call: 'motivation', Context: 'grounding',
        Fact: 'authority', Analogy: 'clarity',
      };
      const emotion = emotionMap[beat.type] || beat.type.toLowerCase();

      // Detect if this beat is near a designated peak
      let intensity = beat.emotionalIntensity;
      for (let pi = 0; pi < peakPositions.length; pi++) {
        if (Math.abs(position - peakPositions[pi]) < 10) {
          // Boost intensity near peaks
          intensity = Math.min(100, intensity + 10);
          // Override emotion near first peak
          if (pi === 0 && !beat.type.includes('Hook')) {
            // Keep original emotion, just boost
          }
        }
      }

      arc.push({
        position,
        emotion,
        intensity,
        description: `Beat ${beat.order}: ${beat.type} — ${beat.pacing} pacing, intensity ${intensity}`,
      });
    }

    // Ensure we have points at key positions even if no beat aligns
    const existingPositions = new Set(arc.map(a => a.position));
    for (let pi = 0; pi < peakPositions.length; pi++) {
      if (!existingPositions.has(peakPositions[pi])) {
        arc.push({
          position: peakPositions[pi],
          emotion: peakEmotions[pi],
          intensity: 85 + pi * 5,
          description: `Designed emotional peak ${pi + 1}: ${peakEmotions[pi]}`,
        });
      }
    }

    // Always end with fulfillment
    const maxIntensity = Math.max(...beats.map(b => b.emotionalIntensity));
    if (!existingPositions.has(100)) {
      arc.push({
        position: 100,
        emotion: 'fulfillment',
        intensity: maxIntensity,
        description: 'Conclusion provides emotional satisfaction and closure',
      });
    }

    // Sort by position
    arc.sort((a, b) => a.position - b.position);

    return arc;
  }

  private async saveOutput(output: NarrativeOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'story.json'), JSON.stringify(output, null, 2));
  }
}
