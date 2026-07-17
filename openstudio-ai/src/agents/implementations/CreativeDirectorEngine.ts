import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { KnowledgeBase } from '../knowledge/KnowledgeBase';
import { NarrativeOutput, StoryBeat, BeatType } from './NarrativeEngine';
import { getCategory, ContentCategory } from '../categories/types';
import { ILLMClient } from '../../infrastructure/llm/ILLMClient';
import { buildLLMChain } from '../../infrastructure/llm/llmChain';
import * as fs from 'fs';
import * as path from 'path';

const LLM_TIMEOUT_MS = 120000;

export interface CreativeDirectorInput {
  narrative: NarrativeOutput;
  visualStyle?: string;
  brandGuidelines?: JSON;
  moodReference?: string;
  /** Kategori konten terdeteksi/eksplisit — menyesuaikan gaya visual & musik. */
  contentCategory?: string;
}

export type PatternInterruptType =
  | 'stop_motion'
  | 'fast_montage'
  | 'diagram'
  | 'physics'
  | 'typography'
  | 'macro'
  | 'archive_footage';

export interface BeatCreativeDirection {
  beatId: string;
  sourceBeatType: BeatType;
  beatDuration?: number;
  emotion: string;
  energy: 'low' | 'medium' | 'high' | 'very_high';
  pace: 'slow' | 'medium' | 'fast';
  color: string;
  cameraEnergy: 'static' | 'gentle' | 'dynamic' | 'aggressive';
  visualDensity: 'minimal' | 'balanced' | 'rich';
  musicMood: string;
  transitionStyle: string;
  editingIntensity: 'calm' | 'moderate' | 'dynamic' | 'aggressive';
  retentionStrategy: string;
  patternInterrupt?: {
    type: PatternInterruptType;
    reason: string;
    frequency: string;
  };
}

export interface ArtisticDecision {
  category: string;
  decision: string;
  options: string[];
  selected: string;
  confidence: number;
  reasoning: string;
  alternatives?: string[];
}

export interface VisualStyleDirection {
  primary: VisualStyleAttribute;
  secondary: VisualStyleAttribute;
  colorPalette: ColorPaletteDirection;
  compositionPreference: string[];
  motionLanguage: string;
}

export interface VisualStyleAttribute {
  quality: string;
  value: string;
  confidence: number;
  reasoning: string;
}

export interface ColorPaletteDirection {
  primary: string[];
  secondary: string[];
  accent: string[];
  temperature: string;
  moodAlignment: string;
  confidence: number;
  reasoning: string;
}

export interface MoodBoardSpec {
  dominantEmotion: string;
  visualTexture: string;
  lightingReference: string;
  colorStory: string;
  atmosphereDescription: string;
  confidence: number;
  reasoning: string;
}

export interface MusicDirection {
  genre: string;
  tempo: string;
  intensity: string;
  emotionalTone: string;
  keyInstruments: string[];
  confidence: number;
  reasoning: string;
}

export interface CreativeDirectionOutput {
  projectTitle: string;
  visualStyle: VisualStyleDirection;
  moodBoard: MoodBoardSpec;
  musicDirection: MusicDirection;
  beatDirections: BeatCreativeDirection[];
  overallCreativeVision: string;
  metadata: CreativeDirectorMetadata;
}

export interface CreativeDirectorMetadata {
  agentId: string;
  agentVersion: string;
  generatedAt: number;
  processingTimeMs: number;
  librariesReferenced: string[];
  narrativeType: string;
  contentCategory: string;
  beatCount: number;
  patternInterruptCount: number;
}

export class CreativeDirectorEngine extends BaseAgent {
  readonly id = 'creative-director';
  readonly name = 'Award-Winning YouTube Creative Director';
  readonly version = '2.0.0';
  readonly description = 'Maximizes viewer retention by deciding per-beat emotion, energy, pace, music mood, transition, editing intensity, visual density, and pattern interrupts';
  readonly capabilities = ['retention_optimization', 'beat_direction', 'pattern_interrupt', 'emotional_pacing', 'music_mood', 'editing_design'];

  private knowledgeBase!: KnowledgeBase;
  private outputDir = 'output';
  /** Chain LLM ber-backup: openrouter(free) -> gemini -> openrouter(paid) -> groq -> ollama. */
  private llmClients: ILLMClient[] = [];

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.knowledgeBase = new KnowledgeBase();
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
      const dirInput = input as unknown as CreativeDirectorInput;

      if (!dirInput.narrative) {
        return Result.fail(new Error('CreativeDirectorEngine: narrative data is required'));
      }

      const direction = await this.createDirection(dirInput);
      direction.metadata.processingTimeMs = Date.now() - startTime;

      await this.saveOutput(direction, correlationId);

      this.setStatus('ready');
      return Result.ok(direction as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }

  private async createDirection(input: CreativeDirectorInput): Promise<CreativeDirectionOutput> {
    const narrative = input.narrative;
    const category = getCategory(input.contentCategory);
    const visualLib = this.knowledgeBase.load<{ composition_rules: { id: string; name: string; description: string; confidence: number; reasoning: string }[] }>('visual_language');
    const emotionLib = this.knowledgeBase.load<{ emotions: { id: string; visual: { colors: string[]; brightness: string; saturation: string; contrast: string; sharpness: string }; lighting: { style: string; temperature: string; intensity: string }; audio: { music_genres: string[]; tempo: string; instruments: string[] } }[] }>('emotion_library');
    const paceLib = this.knowledgeBase.load<{ pacing_types: { id: string; musical_tempo: string }[] }>('pace_library');
    const musicLib = this.knowledgeBase.load<{ genres: { id: string; name: string; emotional_palette: string[]; tempo_range: string; instruments: string[] }[] }>('music_library');

    const dominantEmotion = this.extractDominantEmotion(narrative);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const emotionData = (emotionLib.emotions as any[]).find((e: any) => e.id === dominantEmotion);

    const decisions = this.makeArtisticDecisions(narrative, dominantEmotion, emotionData, visualLib, category);
    const visualStyle = this.determineVisualStyle(dominantEmotion, emotionData, visualLib, decisions, category);
    const moodBoard = this.createMoodBoard(dominantEmotion, emotionData, visualStyle);
    const musicDirection = this.determineMusicDirection(dominantEmotion, emotionData, musicLib, paceLib, category);
    const beatDirections = await this.directBeats(narrative.beats, category);

    return {
      projectTitle: narrative.title,
      visualStyle,
      moodBoard,
      musicDirection,
      beatDirections,
      overallCreativeVision: this.createVision(narrative, visualStyle, moodBoard, beatDirections, category),
      metadata: {
        agentId: this.id,
        agentVersion: this.version,
        generatedAt: Date.now(),
        processingTimeMs: 0,
        librariesReferenced: ['visual_language', 'emotion_library', 'pace_library', 'music_library', 'lighting_library', 'motion_library'],
        narrativeType: narrative.structureType,
        contentCategory: category.id,
        beatCount: beatDirections.length,
        patternInterruptCount: beatDirections.filter((b) => b.patternInterrupt).length,
      },
    };
  }

  // ── Per-beat creative direction (Netflix documentary editor) ─────────────

  private async directBeats(beats: StoryBeat[], category?: ContentCategory): Promise<BeatCreativeDirection[]> {
    const interrupts: PatternInterruptType[] = [
      'stop_motion', 'fast_montage', 'diagram', 'physics',
      'typography', 'macro', 'archive_footage',
    ];

    // Try LLM batch direction first
    try {
      const llmDirections = await this.directBeatsViaLLM(beats);
      if (llmDirections && llmDirections.length === beats.length) {
        return this.applyPacingAndInterrupts(llmDirections, beats, interrupts);
      }
    } catch (e) {
      console.warn(`[CreativeDirectorEngine] LLM direction failed: ${e}, falling back`);
    }

    // FALLBACK: per-beat template (diselaraskan dengan energi kategori)
    return this.directBeatsFallback(beats, interrupts, category);
  }

  private async directBeatsViaLLM(beats: StoryBeat[]): Promise<BeatCreativeDirection[] | null> {
    if (this.llmClients.length === 0) return null;

    const beatSummary = beats.map((b, i) =>
      `[${i}] type=${b.type}, desc="${b.description.slice(0, 80)}", emotion=${b.emotionalIntensity}, pacing=${b.pacing}`
    ).join('\n');

    const prompt = `You are a creative director for YouTube documentaries. Assign per-beat creative direction.

Beats:
${beatSummary}

For each beat output JSON array:
[
  {
    "index": 0,
    "energy": "low|medium|high|very_high",
    "color": "one phrase describing the color palette",
    "cameraEnergy": "static|gentle|dynamic|aggressive",
    "musicMood": "one phrase describing the music mood",
    "transitionStyle": "one transition name",
    "editingIntensity": "calm|moderate|dynamic|aggressive",
    "visualDensity": "minimal|balanced|rich"
  }
]

Rules:
- Hook/Question = high energy, dynamic camera, fast transitions
- Explanation/Evidence = medium energy, gentle camera, clean colors
- Reflection = low energy, static camera, soft colors
- Reveal = very_high energy, aggressive camera, explosive colors
- CTA = medium-high energy, uplifting colors
- Vary colors across beats — no two adjacent beats should have same color
- energy must follow emotional arc: build toward climax at ~75% then resolve`;

    const content = await this.callLLM(
      prompt,
      `Direct ${beats.length} beats for maximum retention.`,
      0.7,
      4096,
    );

    return this.safeParseDirectionJSON(content, beats);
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
        console.warn(`[CreativeDirectorEngine] LLM call failed, trying next client: ${lastError.message}`);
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

  private safeParseDirectionJSON(text: string, beats: StoryBeat[]): BeatCreativeDirection[] | null {
    try {
      const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*$/gm, '').trim();
      const arr = JSON.parse(cleaned);
      if (!Array.isArray(arr)) return null;

      return arr.map((d: any, i: number) => {
        const beat = beats[i];
        if (!beat) return null;
        const energies = ['low', 'medium', 'high', 'very_high'] as const;
        const cameraEnergies = ['static', 'gentle', 'dynamic', 'aggressive'] as const;
        const intensities = ['calm', 'moderate', 'dynamic', 'aggressive'] as const;
        const densities = ['minimal', 'balanced', 'rich'] as const;

        return {
          beatId: beat.id,
          sourceBeatType: beat.type,
          beatDuration: beat.estimatedDuration,
          emotion: beat.type.toLowerCase(),
          energy: energies.includes(d.energy) ? d.energy : 'medium',
          pace: beat.pacing,
          color: d.color || 'balanced_neutral',
          cameraEnergy: cameraEnergies.includes(d.cameraEnergy) ? d.cameraEnergy : 'gentle',
          visualDensity: densities.includes(d.visualDensity) ? d.visualDensity : 'balanced',
          musicMood: d.musicMood || 'neutral_ambient',
          transitionStyle: d.transitionStyle || 'cross_dissolve',
          editingIntensity: intensities.includes(d.editingIntensity) ? d.editingIntensity : 'moderate',
          retentionStrategy: this.retentionStrategyFor(beat, d.energy || 'medium', beat.pacing),
        };
      }).filter(Boolean) as BeatCreativeDirection[];
    } catch {
      return null;
    }
  }

  private directBeatsFallback(beats: StoryBeat[], _interrupts: PatternInterruptType[], category?: ContentCategory): BeatCreativeDirection[] {
    const directions: BeatCreativeDirection[] = [];
    let densityToggle = false;

    // Baseline energi dari kategori — jaga agar fallback tetap selaras tipe topik.
    const catEnergy = category?.creative.energy;
    const catCameraBias: BeatCreativeDirection['cameraEnergy'] | undefined =
      catEnergy === 'very_high' || catEnergy === 'high' ? 'dynamic'
        : catEnergy === 'low' ? 'static'
          : undefined;

    for (const beat of beats) {
      const emotion = beat.type.toLowerCase();
      const energyMap: Record<string, BeatCreativeDirection['energy']> = {
        hook: 'very_high', question: 'high', problem: 'high', conflict: 'very_high',
        explanation: 'medium', example: 'medium', evidence: 'medium', metaphor: 'medium',
        story: 'medium', insight: 'high', reflection: 'low', reveal: 'very_high', cta: 'medium',
      };
      const energy = energyMap[emotion] || 'medium';
      const colorMap: Record<string, string> = {
        hook: 'high_contrast_amber_black', question: 'cool_blue_teal',
        problem: 'desaturated_grey_red', conflict: 'pulsing_red_orange',
        explanation: 'clean_white_blue', example: 'warm_golden_amber',
        evidence: 'neutral_grey_green', metaphor: 'dreamy_purple_cyan',
        story: 'warm_sepia_candlelight', insight: 'bright_yellow_blue_pop',
        reflection: 'soft_muted_pastel', reveal: 'explosive_white_gold',
        cta: 'bright_optimistic_warm',
      };
      const cameraEnergyMap: Record<string, BeatCreativeDirection['cameraEnergy']> = {
        very_high: 'aggressive', high: 'dynamic', medium: 'gentle', low: 'static',
      };
      const musicMoodMap: Record<string, string> = {
        hook: 'anticipatory_driven', question: 'curious_suspense', problem: 'tense',
        conflict: 'rising_tension', explanation: 'calm_focused', example: 'warm_illustrative',
        evidence: 'credible_steady', metaphor: 'whimsical', story: 'intimate_warm',
        insight: 'revelatory', reflection: 'gentle_ambient', reveal: 'climactic_swell',
        cta: 'uplifting_resolve',
      };
      const transitionMap: Record<string, string> = {
        hook: 'hard_cut_on_beat', question: 'whip_pan', problem: 'quick_zoom',
        conflict: 'shake_transition', explanation: 'fade_through_color', example: 'match_cut',
        evidence: 'slide', metaphor: 'morph', story: 'soft_dissolve', insight: 'iris_in',
        reflection: 'slow_fade', reveal: 'flash_frame', cta: 'logo_sting',
      };

      directions.push({
        beatId: beat.id,
        sourceBeatType: beat.type,
        beatDuration: beat.estimatedDuration,
        emotion,
        energy,
        pace: beat.pacing,
        color: colorMap[emotion] || 'balanced_neutral',
        cameraEnergy: catCameraBias ?? cameraEnergyMap[energy] ?? 'gentle',
        visualDensity: densityToggle ? 'rich' : 'minimal',
        musicMood: musicMoodMap[emotion] || 'neutral_ambient',
        transitionStyle: transitionMap[emotion] || 'cross_dissolve',
        editingIntensity: energy === 'very_high' ? 'aggressive' : energy === 'high' ? 'dynamic' : energy === 'low' ? 'calm' : 'moderate' as BeatCreativeDirection['editingIntensity'],
        retentionStrategy: this.retentionStrategyFor(beat, energy, beat.pacing),
      });
      densityToggle = !densityToggle;
    }

    return directions;
  }

  private applyPacingAndInterrupts(
    directions: BeatCreativeDirection[],
    beats: StoryBeat[],
    interrupts: PatternInterruptType[]
  ): BeatCreativeDirection[] {
    let cumulativeTime = 0;
    let lastInterruptTime = 0;
    let lastPacing: 'slow' | 'medium' | 'fast' | null = null;
    let pacingDuration = 0;

    return directions.map((dir, idx) => {
      const duration = dir.beatDuration || 8;
      cumulativeTime += duration;

      const pace = this.enforcePacingVariety(beats[idx].pacing, lastPacing, pacingDuration, duration);
      if (pace === lastPacing) {
        pacingDuration += duration;
      } else {
        pacingDuration = duration;
        lastPacing = pace;
      }
      dir.pace = pace;

      const isInterruptWindow = cumulativeTime >= 20 && (cumulativeTime - lastInterruptTime) >= 20;
      if (isInterruptWindow) {
        lastInterruptTime = cumulativeTime;
        dir.patternInterrupt = {
          type: interrupts[Math.floor(Math.random() * interrupts.length)],
          reason: this.interruptReason(interrupts[Math.floor(Math.random() * interrupts.length)], beats[idx]),
          frequency: 'every_20s',
        };
      }

      return dir;
    });
  }

  private enforcePacingVariety(
    beatPace: string,
    lastPacing: 'slow' | 'medium' | 'fast' | null,
    pacingDuration: number,
    currentDuration: number
  ): 'slow' | 'medium' | 'fast' {
    const paceMap: Record<string, 'slow' | 'medium' | 'fast'> = {
      slow: 'slow', medium: 'medium', fast: 'fast',
    };
    let pace = paceMap[beatPace] || 'medium';
    if (lastPacing && lastPacing === pace && pacingDuration + currentDuration > 30) {
      const alternatives = (['slow', 'medium', 'fast'] as const).filter(p => p !== pace);
      pace = alternatives[Math.floor(Math.random() * alternatives.length)];
    }
    return pace;
  }

  private retentionStrategyFor(beat: StoryBeat, energy: string, pace: string): string {
    const strategies: string[] = [];
    if (beat.type === 'Hook' || beat.type === 'Question') {
      strategies.push('Open with a gap; withhold the answer to force continued viewing');
    }
    if (beat.type === 'Reveal' || beat.type === 'Conflict') {
      strategies.push('High-energy payoff moment — deliver the promised answer with maximum impact');
    }
    if (beat.type === 'Explanation' || beat.type === 'Evidence') {
      strategies.push('Anchor abstract ideas to a concrete visual so comprehension sticks');
    }
    if (beat.type === 'Story' || beat.type === 'Example') {
      strategies.push('Humanize the data — relatable moment rebuilds emotional connection');
    }
    if (beat.type === 'Reflection' || beat.type === 'CTA') {
      strategies.push('Slow the breath; give the viewer a personal stake to carry forward');
    }
    if (energy === 'very_high' || pace === 'fast') {
      strategies.push('Spike dopamine with rapid cuts to reset attention');
    }
    if (strategies.length === 0) strategies.push('Maintain steady engagement through visual variety');
    return strategies.join('; ');
  }

  private interruptReason(type: PatternInterruptType, beat: StoryBeat): string {
    switch (type) {
      case 'stop_motion': return `Beat ${beat.order} (${beat.type}) uses stop-motion rhythm to break visual monotony`;
      case 'fast_montage': return `Beat ${beat.order} (${beat.type}) cuts a rapid montage to re-engage wandering eyes`;
      case 'diagram': return `Beat ${beat.order} (${beat.type}) surfaces an animated diagram to make structure visible`;
      case 'physics': return `Beat ${beat.order} (${beat.type}) deploys a physics simulation to illustrate the mechanism`;
      case 'typography': return `Beat ${beat.order} (${beat.type}) drops a bold kinetic type card as visual reset`;
      case 'macro': return `Beat ${beat.order} (${beat.type}) zooms to macro detail for a reality check`;
      case 'archive_footage': return `Beat ${beat.order} (${beat.type}) inserts archival footage to add historical weight`;
      default: return `Beat ${beat.order} (${beat.type}) pattern interrupt`;
    }
  }

  // ── Legacy global direction (kept for backward compatibility) ──────────────

  private extractDominantEmotion(narrative: NarrativeOutput): string {
    if (narrative.emotionalArc.length > 0) {
      const peakPoint = narrative.emotionalArc.reduce((max, p) => (p.intensity > max.intensity ? p : max));
      return peakPoint.emotion;
    }
    return 'curiosity';
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private makeArtisticDecisions(
    narrative: NarrativeOutput,
    dominantEmotion: string,
    emotionData: any,
    visualLib: { composition_rules: { id: string; name: string; description: string; confidence: number; reasoning: string }[] },
    category?: ContentCategory
  ): ArtisticDecision[] {
    const decisions: ArtisticDecision[] = [];

    decisions.push({
      category: 'color_strategy',
      decision: 'Primary color palette direction',
      options: emotionData?.visual.colors || ['warm_tones', 'cool_tones', 'neutral_palette'],
      selected: emotionData?.visual.colors[0] || 'warm_neutral',
      confidence: 0.93,
      reasoning: `Color palette driven by dominant emotion "${dominantEmotion}" which maps to ${emotionData?.visual.colors?.join(', ') || 'balanced tones'} for emotional alignment`,
      alternatives: ['complementary_contrast', 'monochromatic'],
    });

    decisions.push({
      category: 'composition',
      decision: 'Primary composition approach',
      options: visualLib.composition_rules.map((r) => r.name),
      selected: 'Rule of Thirds',
      confidence: 0.95,
      reasoning: 'Rule of Thirds provides the most versatile and widely recognized compositional foundation',
      alternatives: ['Golden Ratio', 'Symmetry', 'Leading Lines'],
    });

    decisions.push({
      category: 'lighting',
      decision: 'Lighting style selection',
      options: ['high_key', 'low_key', 'natural', 'chiaroscuro', 'golden_hour'],
      selected: emotionData?.lighting.style || 'natural',
      confidence: 0.91,
      reasoning: `Lighting style "${emotionData?.lighting.style || 'natural'}" selected to reinforce the ${dominantEmotion} emotional tone`,
      alternatives: ['three_point', 'practical'],
    });

    const cameraByEnergy: Record<string, string> = {
      low: 'static_composed', medium: 'smooth_fluid', high: 'dynamic_handheld', very_high: 'mixed',
    };
    const cameraSelected = category ? cameraByEnergy[category.creative.energy] : (narrative.structureType === 'educational_flow' ? 'static_composed' : 'smooth_fluid');
    decisions.push({
      category: 'camera_movement',
      decision: 'Primary camera movement language',
      options: ['static_composed', 'smooth_fluid', 'dynamic_handheld', 'mixed'],
      selected: cameraSelected,
      confidence: 0.88,
      reasoning: category
        ? `Kategori "${category.label}" (energi ${category.creative.energy}) menuntut gerak kamera ${cameraSelected}.`
        : `${narrative.structureType === 'educational_flow' ? 'Educational content benefits from stable, composed framing for clarity' : 'Smooth fluid movement enhances narrative immersion and emotional engagement'}`,
      alternatives: ['dynamic_handheld'],
    });

    decisions.push({
      category: 'pacing',
      decision: 'Overall editorial pacing',
      options: ['very_slow', 'slow', 'moderate', 'fast', 'very_fast'],
      selected: 'moderate',
      confidence: 0.90,
      reasoning: 'Moderate pacing balances engagement with comprehension for broad audience appeal',
      alternatives: ['slow', 'fast'],
    });

    return decisions;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private determineVisualStyle(
    dominantEmotion: string,
    emotionData: any,
    _visualLib: any,
    decisions: ArtisticDecision[],
    category?: ContentCategory
  ): VisualStyleDirection {
    const compositionDecision = decisions.find((d) => d.category === 'composition');
    const motionLanguage = category
      ? { low: 'static_composed', medium: 'smooth_fluid', high: 'dynamic_handheld', very_high: 'mixed' }[category.creative.energy]
      : (decisions.find((d) => d.category === 'camera_movement')?.selected || 'static_composed');

    return {
      primary: {
        quality: 'visual_approach',
        value: `${emotionData?.visual.brightness || 'balanced'}_${emotionData?.visual.contrast || 'medium'}_contrast${category ? ` (${category.creative.visualStyle})` : ''}`,
        confidence: 0.89,
        reasoning: `Visual approach calibrated to ${dominantEmotion} emotional context${category ? `, gaya kategori "${category.creative.visualStyle}"` : ''}`,
      },
      secondary: {
        quality: 'texture',
        value: emotionData?.visual.sharpness || 'balanced',
        confidence: 0.85,
        reasoning: `Texture quality ${emotionData?.visual.sharpness || 'balanced'} selected to support the visual narrative`,
      },
      colorPalette: {
        primary: emotionData?.visual.colors?.slice(0, 2) || ['#4A90D9', '#2ECC71'],
        secondary: [this.getComplementaryColor(emotionData?.visual.colors?.[0] || '#4A90D9')],
        accent: ['#FFD700'],
        temperature: emotionData?.lighting.temperature || category?.creative.colorMood || 'neutral_balanced',
        moodAlignment: dominantEmotion,
        confidence: 0.92,
        reasoning: `Color palette engineered to evoke ${dominantEmotion} while maintaining visual harmony and readability${category ? ` (mood: ${category.creative.colorMood})` : ''}`,
      },
      compositionPreference: [compositionDecision?.selected || 'Rule of Thirds'],
      motionLanguage,
    };
  }

  private getComplementaryColor(hex: string): string {
    const colorMap: Record<string, string> = {
      '#FFD700': '#800080', '#FF6B35': '#00C4E8', '#FFE135': '#1ECBE1', '#4A4A6A': '#B5B591',
      '#6B5B7B': '#94A484', '#3B3B5B': '#C4C4A4', '#7B8B9B': '#847464', '#FF0000': '#00FFFF',
      '#FF4500': '#00BAFF', '#00FF00': '#FF00FF', '#1A1A2E': '#E5E5D1', '#2D2D44': '#D2D2BB',
      '#87CEEB': '#783112', '#98FB98': '#670467', '#4A90D9': '#B56F26',
    };
    return colorMap[hex] || '#808080';
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private createMoodBoard(
    dominantEmotion: string,
    emotionData: any,
    visualStyle: VisualStyleDirection
  ): MoodBoardSpec {
    return {
      dominantEmotion,
      visualTexture: emotionData?.visual?.brightness === 'high' ? 'crisp_clean' : 'soft_atmospheric',
      lightingReference: emotionData?.lighting?.style || 'natural',
      colorStory: `${visualStyle.colorPalette.primary.join('-to-')} with ${visualStyle.colorPalette.accent[0]} accents`,
      atmosphereDescription: `A ${dominantEmotion}-driven visual atmosphere with ${emotionData?.lighting?.temperature || 'balanced'} tones`,
      confidence: 0.87,
      reasoning: `Mood board synthesized from ${dominantEmotion} emotional targeting and visual style decisions`,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private determineMusicDirection(
    dominantEmotion: string,
    emotionData: any,
    _musicLib: any,
    _paceLib: any,
    category?: ContentCategory
  ): MusicDirection {
    return {
      genre: category?.creative.musicGenre || emotionData?.audio.music_genres?.[0] || 'ambient',
      tempo: emotionData?.audio.tempo || 'moderate',
      intensity: dominantEmotion === 'excitement' || dominantEmotion === 'anger' ? 'high' : 'moderate',
      emotionalTone: dominantEmotion,
      keyInstruments: emotionData?.audio.instruments?.slice(0, 3) || ['piano', 'strings'],
      confidence: 0.90,
      reasoning: category
        ? `Music direction untuk kategori "${category.label}" menggunakan genre ${category.creative.musicGenre}, diselaraskan dengan emosi dominan ${dominantEmotion}.`
        : `Music direction aligned with ${dominantEmotion} emotional target using genre and instrumentation from emotion library`,
    };
  }

  private createVision(
    narrative: NarrativeOutput,
    _visualStyle: VisualStyleDirection,
    moodBoard: MoodBoardSpec,
    beatDirections: BeatCreativeDirection[],
    category?: ContentCategory
  ): string {
    const interruptCount = beatDirections.filter((b) => b.patternInterrupt).length;
    const base = `A ${narrative.structureType.replace('_', ' ')} narrative engineered for maximum retention: ${beatDirections.length} beats, each with its own emotion/energy/pace/color/camera identity. ${interruptCount} pattern interrupts every 20s (stop motion, fast montage, diagram, physics, typography, macro, archive footage). Visual density alternates rich/minimal per beat. No pacing stays constant beyond 30s. The ${moodBoard.dominantEmotion} emotional core drives every cut.`;
    return category ? `${base} Kategori konten: ${category.label}.` : base;
  }

  private async saveOutput(output: CreativeDirectionOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'creative_direction.json'), JSON.stringify(output, null, 2));
  }
}
