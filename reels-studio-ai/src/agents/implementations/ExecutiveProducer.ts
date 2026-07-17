import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import * as fs from 'fs';
import * as path from 'path';

export interface ExecutiveProducerInput {
  topic: string;
  targetLanguage: string;
  videoDuration: number;
  audience: string;
  videoStyle: string;
  platform?: string;
}

export interface ProductionStage {
  id: string;
  name: string;
  description: string;
  estimatedDuration: number;
  dependencies: string[];
  requiredAgentIds: string[];
}

export interface NarrationEstimate {
  totalWords: number;
  durationSeconds: number;
  wordsPerMinute: number;
  languageFactor: number;
}

export interface ProductionPlan {
  structure: string;
  hookStrategy: string;
  pacingStrategy: string;
  visualDensity: string;
  emotionalArc: string[];
  keyMoments: { time: number; description: string }[];
}

export interface AgentRequirement {
  agentId: string;
  agentName: string;
  purpose: string;
  mandatory: boolean;
}

export interface ExecutiveProducerOutput {
  projectId: string;
  topic: string;
  targetLanguage: string;
  videoDuration: number;
  audience: string;
  videoStyle: string;
  projectGoal: string;
  stages: ProductionStage[];
  narrationEstimate: NarrationEstimate;
  productionPlan: ProductionPlan;
  requiredAgents: AgentRequirement[];
  validation: {
    allInputsValid: boolean;
    warnings: string[];
    errors: string[];
  };
  metadata: {
    agentId: string;
    agentVersion: string;
    generatedAt: number;
    processingTimeMs: number;
    inputSummary: string;
  };
}

export class ExecutiveProducer extends BaseAgent {
  readonly id = 'executive-producer';
  readonly name = 'Executive Producer';
  readonly version = '1.0.0';
  readonly description = 'Analyzes project goals, plans production stages, estimates narration, decides required agents, produces project.json';
  readonly capabilities = ['production_planning', 'project_analysis', 'stage_management', 'resource_planning'];

  private outputDir = 'output';

  async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    return result;
  }

  async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    this.setStatus('busy');
    const startTime = Date.now();
    try {
      const epInput = input as unknown as ExecutiveProducerInput;
      const errors: string[] = [];
      const warnings: string[] = [];

      // Validate inputs
      if (!epInput.topic || epInput.topic.trim().length === 0) {
        errors.push('topic is required');
      }
      if (!epInput.targetLanguage || epInput.targetLanguage.trim().length === 0) {
        errors.push('targetLanguage is required');
      }
      const isFacebook = epInput.platform === 'facebook' || epInput.platform === 'reels';
      if (!epInput.videoDuration || epInput.videoDuration < 10) {
        errors.push('videoDuration must be at least 10 seconds (15-60s recommended for Reels)');
      }
      // Clamp duration for Facebook Reels (15-90 seconds optimal)
      if (isFacebook && epInput.videoDuration > 90) {
        epInput.videoDuration = 60;
      }
      if (!epInput.audience || epInput.audience.trim().length === 0) {
        errors.push('audience is required');
      }
      if (!epInput.videoStyle || epInput.videoStyle.trim().length === 0) {
        errors.push('videoStyle is required');
      }

      // Language word-rate factor
      const langRateMap: Record<string, { wpm: number; factor: number }> = {
        'en': { wpm: 150, factor: 1.0 },
        'id': { wpm: 130, factor: 0.87 },
        'es': { wpm: 145, factor: 0.97 },
        'fr': { wpm: 140, factor: 0.93 },
        'de': { wpm: 135, factor: 0.90 },
        'ja': { wpm: 100, factor: 0.67 },
        'zh': { wpm: 90, factor: 0.60 },
        'ko': { wpm: 95, factor: 0.63 },
        'ar': { wpm: 120, factor: 0.80 },
        'pt': { wpm: 145, factor: 0.97 },
        'ru': { wpm: 125, factor: 0.83 },
        'nl': { wpm: 140, factor: 0.93 },
        'it': { wpm: 145, factor: 0.97 },
        'tr': { wpm: 130, factor: 0.87 },
        'vi': { wpm: 120, factor: 0.80 },
        'th': { wpm: 110, factor: 0.73 },
      };
      const lang = epInput.targetLanguage.toLowerCase().slice(0, 2);
      const langInfo = langRateMap[lang] || { wpm: 140, factor: 0.93 };

      // Estimate narration: speech fills ~95% of runtime for short-form (almost no dead air), 60% for long-form
      const speechRatio = isFacebook ? 0.95 : 0.60;
      const narrationSeconds = epInput.videoDuration * speechRatio;
      const totalWords = Math.round(narrationSeconds * (langInfo.wpm / 60));

      // Build production stages
      const stages: ProductionStage[] = [
        {
          id: 'pre-production',
          name: 'Research & Scripting',
          description: `Research topic "${epInput.topic}", produce structured research, write script in ${epInput.targetLanguage} with ${totalWords} words, design narrative arc`,
          estimatedDuration: epInput.videoDuration * 0.15,
          dependencies: [],
          requiredAgentIds: ['research-agent', 'script-agent', 'narrative-engine'],
        },
        {
          id: 'creative-direction',
          name: 'Creative Direction & Visual Planning',
          description: `Define ${epInput.videoStyle} visual style, color system, music direction, shot-by-shot visual plan, storyboard, asset plan`,
          estimatedDuration: epInput.videoDuration * 0.10,
          dependencies: ['pre-production'],
          requiredAgentIds: ['creative-director-engine', 'visual-reasoning-engine', 'storyboard-engine', 'asset-director'],
        },
        {
          id: 'asset-generation',
          name: 'Asset Generation & Voiceover',
          description: `Generate voiceover in ${epInput.targetLanguage} (${langInfo.wpm} wpm, ${narrationSeconds.toFixed(0)}s narration), create subtitles, compose timeline`,
          estimatedDuration: epInput.videoDuration * 0.25,
          dependencies: ['creative-direction'],
          requiredAgentIds: ['tts-generator', 'video-composer'],
        },
        {
          id: 'rendering',
          name: 'Rendering & Post-Production',
          description: `Render final video at ${epInput.videoStyle} quality, apply color grading, loudness normalization, transitions`,
          estimatedDuration: epInput.videoDuration * 0.35,
          dependencies: ['asset-generation'],
          requiredAgentIds: ['rendering-engine'],
        },
        {
          id: 'quality-control',
          name: 'Quality Control & Publishing',
          description: 'Validate output quality, generate SEO metadata, thumbnail, chapters, package for distribution',
          estimatedDuration: epInput.videoDuration * 0.15,
          dependencies: ['rendering'],
          requiredAgentIds: ['quality-control-engine', 'publishing-engine'],
        },
      ];

      // Production plan
      const plan: ProductionPlan = {
        structure: isFacebook ? 'reels_hook_body_cta' : this.inferStructure(epInput.videoDuration),
        hookStrategy: isFacebook ? 'scroll_stopper_0_to_2s' : this.inferHookStrategy(epInput.videoStyle, epInput.audience),
        pacingStrategy: isFacebook ? 'ultra_fast_continuous' : this.inferPacing(epInput.videoDuration, epInput.videoStyle),
        visualDensity: isFacebook ? 'maximum_density_rapid_cuts' : this.inferVisualDensity(epInput.videoDuration),
        emotionalArc: isFacebook ? ['curiosity', 'urgency', 'revelation', 'fomo'] : this.buildEmotionalArc(epInput.videoDuration),
        keyMoments: isFacebook ? this.buildReelsKeyMoments(epInput.videoDuration) : this.buildKeyMoments(epInput.videoDuration),
      };

      // Required agents
      const allAgentIds = new Set(stages.flatMap(s => s.requiredAgentIds));
      const requiredAgents: AgentRequirement[] = Array.from(allAgentIds).map(id => ({
        agentId: id,
        agentName: this.agentDisplayName(id),
        purpose: stages.find(s => s.requiredAgentIds.includes(id))?.description || '',
        mandatory: true,
      }));

      // Project goal statement
      const goalStatement = isFacebook
        ? `Create a scroll-stopping Facebook Reel in ${epInput.targetLanguage} about "${epInput.topic}" targeting ${epInput.audience} audience, ${epInput.videoDuration}s duration. Hook MUST grab attention in 0-2 seconds. Heavy text overlays for sound-off viewing. Fast pacing, high visual density, emotionally engaging. End with share/save CTA.`
        : `Create a premium ${epInput.videoStyle} documentary in ${epInput.targetLanguage} about "${epInput.topic}" targeting ${epInput.audience} audience, ${epInput.videoDuration}s duration, with high viewer retention, visually rich storytelling, emotional pacing, cinematic editing, diverse visual language, and minimal repetition.`;

      const output: ExecutiveProducerOutput = {
        projectId: correlationId,
        topic: epInput.topic,
        targetLanguage: epInput.targetLanguage,
        videoDuration: epInput.videoDuration,
        audience: epInput.audience,
        videoStyle: epInput.videoStyle,
        projectGoal: goalStatement,
        stages,
        narrationEstimate: {
          totalWords,
          durationSeconds: narrationSeconds,
          wordsPerMinute: langInfo.wpm,
          languageFactor: langInfo.factor,
        },
        productionPlan: plan,
        requiredAgents,
        validation: {
          allInputsValid: errors.length === 0,
          warnings,
          errors,
        },
        metadata: {
          agentId: this.id,
          agentVersion: this.version,
          generatedAt: Date.now(),
          processingTimeMs: Date.now() - startTime,
          inputSummary: `topic="${epInput.topic}" lang=${epInput.targetLanguage} dur=${epInput.videoDuration}s audience=${epInput.audience} style=${epInput.videoStyle}`,
        },
      };

      // Write project.json
      const dir = path.join(this.outputDir, correlationId);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(output, null, 2));

      this.setStatus('ready');
      return Result.ok(output as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }

  private buildReelsKeyMoments(duration: number): { time: number; description: string }[] {
    const moments: { time: number; description: string }[] = [];
    moments.push({ time: 0, description: 'Scroll-stopping hook (0-2s) — bold text + shocking visual' });
    moments.push({ time: duration * 0.08, description: 'Problem introduction — why viewer should care' });
    moments.push({ time: duration * 0.25, description: 'Key insight / revelation' });
    moments.push({ time: duration * 0.50, description: 'Mid-point twist or deeper insight' });
    moments.push({ time: duration * 0.70, description: 'Practical takeaway / how-to' });
    moments.push({ time: duration * 0.85, description: 'CTA — share this, tag a friend, follow for more' });
    return moments;
  }

  private inferStructure(duration: number): string {
    if (duration <= 120) return 'compressed_single_arc';
    if (duration <= 300) return 'three_act_with_chapters';
    if (duration <= 600) return 'multi_chapter_documentary';
    return 'episodic_with_part_breaks';
  }

  private inferHookStrategy(style: string, _audience: string): string {
    const styleLower = style.toLowerCase();
    if (styleLower.includes('cinematic') || styleLower.includes('documentary')) {
      return 'visual_hook_with_music_build';
    }
    if (styleLower.includes('educational') || styleLower.includes('tutorial')) {
      return 'curiosity_gap_or_shocking_stat';
    }
    if (styleLower.includes('entertainment') || styleLower.includes('vlog')) {
      return 'story_opener_with_personal_angle';
    }
    return 'question_or_bold_statement';
  }

  private inferPacing(duration: number, _style: string): string {
    if (duration <= 120) return 'fast_paced_continuous';
    if (duration <= 300) return 'dynamic_varied';
    if (duration <= 600) return 'rhythmic_with_breathing_room';
    return 'structured_with_section_pauses';
  }

  private inferVisualDensity(duration: number): string {
    if (duration <= 120) return 'high_density_rapid_cuts';
    if (duration <= 300) return 'moderate_density_varied';
    return 'balanced_density_with_breathing_room';
  }

  private buildEmotionalArc(duration: number): string[] {
    if (duration <= 120) {
      return ['curiosity', 'engagement', 'revelation', 'satisfaction'];
    }
    if (duration <= 300) {
      return ['curiosity', 'hope', 'challenge', 'tension', 'revelation', 'inspiration', 'empowerment'];
    }
    return ['curiosity', 'intrigue', 'hope', 'challenge', 'tension', 'revelation', 'inspiration', 'determination', 'empowerment', 'call_to_action'];
  }

  private buildKeyMoments(duration: number): { time: number; description: string }[] {
    const moments: { time: number; description: string }[] = [];
    moments.push({ time: 0, description: 'Cold open / hook' });
    moments.push({ time: duration * 0.05, description: 'Title card' });
    moments.push({ time: duration * 0.15, description: 'Context establishment' });
    moments.push({ time: duration * 0.30, description: 'First major insight' });
    moments.push({ time: duration * 0.50, description: 'Mid-point revelation / twist' });
    moments.push({ time: duration * 0.70, description: 'Climax / deepest insight' });
    moments.push({ time: duration * 0.85, description: 'Synthesis & takeaway' });
    moments.push({ time: duration * 0.95, description: 'Call to action' });
    return moments;
  }

  private agentDisplayName(agentId: string): string {
    const map: Record<string, string> = {
      'research-agent': 'Research Agent',
      'script-agent': 'Script Agent',
      'narrative-engine': 'Narrative Engine',
      'creative-director-engine': 'Creative Director Engine',
      'visual-reasoning-engine': 'Visual Reasoning Engine',
      'storyboard-engine': 'Storyboard Engine',
      'asset-director': 'Asset Director',
      'tts-generator': 'TTS Generator',
      'video-composer': 'Video Composer',
      'rendering-engine': 'Rendering Engine',
      'quality-control-engine': 'Quality Control Engine',
      'publishing-engine': 'Publishing Engine',
    };
    return map[agentId] || agentId;
  }
}
