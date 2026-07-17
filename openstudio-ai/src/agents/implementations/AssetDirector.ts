import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { StoryboardOutput, StoryboardShot, StoryboardScene } from './StoryboardEngine';
import { VisualPlanOutput, ParagraphVisualAnalysis, CinematicScene } from './VisualReasoningEngine';
import * as fs from 'fs';
import * as path from 'path';

export type AssetType =
  | 'real_footage'
  | 'local_footage'
  | 'stock_footage'
  | 'motion_graphic'
  | 'diagram'
  | 'stop_motion'
  | 'ai_video'
  | 'ai_image';

export interface SemanticKeywords {
  primary: string;
  secondary: string;
  object: string;
  environment: string;
  emotion: string;
  action: string;
  camera: string;
  lighting: string;
  alternative: string;
  metaphor: string;
}

export interface BackupConcept {
  concept: string;
  searchQuery: string;
  confidence: number;
  reasoning: string;
}

export interface AssetDescription {
  subject: string;
  action: string;
  style: string;
  colorScheme: string;
  compositionNotes: string;
  lighting: string;
  referenceImages: string[];
}

export interface AssetPlanShot {
  shotNumber: number;
  id: string;
  sceneNumber: number;
  sceneName: string;
  semanticKeywords: SemanticKeywords;
  backupConcepts: BackupConcept[];
  primaryAsset: AssetAssignment;
  fallbackChain: AssetAssignment[];
}

export interface AssetAssignment {
  assetType: AssetType;
  searchKeyword: string;
  width?: number;
  height?: number;
  confidence: number;
  reasoning: string;
  conceptMatch?: number;
  emotionMatch?: number;
  visualContinuity?: number;
  productionFeasibility?: number;
  assetDescription?: AssetDescription;
  generationPrompt?: string;
  negativePrompt?: string;
  styleReference?: string;
}

export interface AssetPlanMetadata {
  agentId: string;
  agentVersion: string;
  generatedAt: number;
  processingTimeMs: number;
  totalScenes: number;
  totalShots: number;
  assetTypeDistribution: Record<AssetType, number>;
  averageConfidence: number;
  inputStoryboardId: string;
}

export interface AssetPlanScene {
  sceneNumber: number;
  name: string;
  shots: AssetPlanShot[];
}

export interface AssetPlanOutput {
  projectTitle: string;
  scenes: AssetPlanScene[];
  metadata: AssetPlanMetadata;
}

export class AssetDirector extends BaseAgent {
  readonly id = 'asset-director';
  readonly name = 'Asset Director';
  readonly version = '2.0.0';
  readonly description = 'Searches by visual meaning — generates 10 semantic keywords + 5 backup concepts per shot, prefers video over image';
  readonly capabilities = ['semantic_keywords', 'visual_meaning_search', 'backup_concepts', 'video_first_strategy'];

  private outputDir = 'output';

  private readonly fallbackMap: Record<AssetType, AssetType[]> = {
    real_footage: ['local_footage', 'stock_footage', 'motion_graphic', 'stop_motion', 'ai_video', 'ai_image'],
    local_footage: ['stock_footage', 'motion_graphic', 'stop_motion', 'ai_video', 'ai_image'],
    stock_footage: ['motion_graphic', 'stop_motion', 'ai_video', 'ai_image'],
    motion_graphic: ['stop_motion', 'ai_video', 'ai_image'],
    diagram: ['motion_graphic', 'stop_motion', 'ai_video', 'ai_image'],
    stop_motion: ['motion_graphic', 'ai_video', 'ai_image'],
    ai_video: ['motion_graphic', 'stop_motion', 'ai_image'],
    ai_image: ['motion_graphic', 'stop_motion'],
  };

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    return result;
  }

  public async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    const startTime = Date.now();
    this.setStatus('busy');

    try {
      const raw = input as Record<string, unknown>;
      let storyboard: StoryboardOutput;
      let visualPlan: VisualPlanOutput | null = null;

      if (raw.storyboard) {
        storyboard = raw.storyboard as StoryboardOutput;
        visualPlan = (raw.visualPlan as VisualPlanOutput) || null;
      } else {
        storyboard = input as unknown as StoryboardOutput;
      }

      if (!storyboard.scenes || storyboard.scenes.length === 0) {
        const fallback = this.buildFallbackPlan(correlationId);
        fallback.metadata.processingTimeMs = Date.now() - startTime;
        await this.saveOutput(fallback, correlationId);
        this.setStatus('ready');
        return Result.ok(fallback as unknown as JSON);
      }

      const plan = this.buildAssetPlan(storyboard, visualPlan, correlationId);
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

  private buildAssetPlan(
    storyboard: StoryboardOutput,
    visualPlan: VisualPlanOutput | null,
    _correlationId: string
  ): AssetPlanOutput {
    const assetScenes: AssetPlanScene[] = [];
    const distribution: Record<AssetType, number> = {
      real_footage: 0, local_footage: 0, stock_footage: 0,
      motion_graphic: 0, diagram: 0, stop_motion: 0,
      ai_video: 0, ai_image: 0,
    };
    let totalConfidence = 0;
    let totalShots = 0;

    for (const scene of storyboard.scenes) {
      const assetShots: AssetPlanShot[] = [];

      for (const shot of scene.shots) {
        const analysis = this.findAnalysisForShot(shot, scene, visualPlan);
        const cinematicScene = this.findCinematicScene(shot, scene, visualPlan);
        const keywords = this.generateSemanticKeywords(shot, scene, analysis, cinematicScene);
        const backupConcepts = this.generateBackupConcepts(shot, keywords);
        const primaryAsset = this.determinePrimaryAsset(shot, scene);
        const fallbackChain = this.buildFallbackChain(primaryAsset.assetType, shot, scene, keywords);

        this.applySelectionCriteria(primaryAsset, shot, scene, analysis);
        this.generateAssetDescription(primaryAsset, shot, scene, analysis);
        this.generateAIPrompt(primaryAsset, shot, scene, keywords);

        assetShots.push({
          shotNumber: shot.shotNumber,
          id: shot.id,
          sceneNumber: scene.sceneNumber,
          sceneName: scene.name,
          semanticKeywords: keywords,
          backupConcepts,
          primaryAsset,
          fallbackChain,
        });

        distribution[primaryAsset.assetType]++;
        totalConfidence += primaryAsset.confidence;
        totalShots++;
      }

      assetScenes.push({
        sceneNumber: scene.sceneNumber,
        name: scene.name,
        shots: assetShots,
      });
    }

    return {
      projectTitle: storyboard.projectTitle,
      scenes: assetScenes,
      metadata: {
        agentId: this.id,
        agentVersion: this.version,
        generatedAt: Date.now(),
        processingTimeMs: 0,
        totalScenes: assetScenes.length,
        totalShots,
        assetTypeDistribution: distribution,
        averageConfidence: totalShots > 0 ? Math.round((totalConfidence / totalShots) * 100) / 100 : 0,
        inputStoryboardId: storyboard.metadata.inputVisualPlanId,
      },
    };
  }

  // ── Semantic keyword generation (visual meaning, not narration) ────────────

  private generateSemanticKeywords(
    shot: StoryboardShot,
    _scene: StoryboardScene,
    analysis: ParagraphVisualAnalysis | null,
    _cinematicScene: CinematicScene | null
  ): SemanticKeywords {
    const shotType = shot.camera.shotType;
    const emotion = shot.emotion;
    const purpose = shot.purpose;
    const lighting = shot.lighting.setup;
    const motion = shot.motion;

    const metaphor = analysis?.step6?.label || '';
    const category = analysis?.step2 || 'General';
    const trigger = analysis?.step1?.psychologicalTrigger || '';

    const primary = this.buildPrimaryKeyword(metaphor, category, emotion, purpose);
    const secondary = this.buildSecondaryKeyword(shotType, category, metaphor);
    const object = this.buildObjectKeyword(metaphor, category, shotType);
    const environment = this.buildEnvironmentKeyword(metaphor, category);
    const emotionKw = this.buildEmotionKeyword(emotion, trigger);
    const action = this.buildActionKeyword(purpose, motion, metaphor);
    const cameraKw = `${shotType} camera angle`;
    const lightingKw = this.buildLightingKeyword(lighting, emotion);
    const alternative = this.buildAlternativeKeyword(metaphor, category, shotType);
    const metaphorKw = metaphor || `${category} concept visualization`;

    return { primary, secondary, object, environment, emotion: emotionKw, action, camera: cameraKw, lighting: lightingKw, alternative, metaphor: metaphorKw };
  }

  private buildPrimaryKeyword(metaphor: string, category: string, emotion: string, purpose: string): string {
    if (metaphor) return `${metaphor} ${category.toLowerCase()} metaphor`;
    const base = `${category.toLowerCase()} ${purpose.toLowerCase()} visualization`;
    if (emotion) return `${emotion.toLowerCase()} ${base}`;
    return base;
  }

  private buildSecondaryKeyword(shotType: string, category: string, metaphor: string): string {
    if (metaphor) return `${metaphor} ${shotType.toLowerCase()} shot`;
    return `${category.toLowerCase()} ${shotType.toLowerCase()} cinematic`;
  }

  private buildObjectKeyword(metaphor: string, category: string, shotType: string): string {
    if (metaphor) return `${metaphor} central object`;
    return `${category.toLowerCase()} subject ${shotType.toLowerCase()}`;
  }

  private buildEnvironmentKeyword(metaphor: string, category: string): string {
    const envMap: Record<string, string> = {
      Psychological: 'abstract mental space',
      Emotional: 'atmospheric emotional landscape',
      Philosophical: 'infinite conceptual space',
      Behavioral: 'daily life environment',
      Scientific: 'laboratory or natural setting',
      Business: 'corporate or market environment',
      Historical: 'period setting',
      Physical: 'natural or mechanical environment',
      Political: 'institutional space',
      Economic: 'market or resource environment',
      Mathematical: 'abstract geometric space',
    };
    const base = envMap[category] || 'neutral environment';
    if (metaphor) return `${metaphor} environment`;
    return base;
  }

  private buildEmotionKeyword(emotion: string, trigger: string): string {
    const triggerMap: Record<string, string> = {
      'Fear — avoid negative outcome': 'anxious tense atmosphere',
      'Aspiration — desire to achieve': 'aspiring uplifting mood',
      'Curiosity — gap in knowledge': 'mysterious intriguing mood',
      'Surprise — correct misconception': 'surprising revelatory mood',
      'Empowerment — personal agency': 'empowering confident mood',
    };
    const base = triggerMap[trigger] || `${emotion.toLowerCase()} mood cinematic`;
    return base;
  }

  private buildActionKeyword(purpose: string, motion: string, metaphor: string): string {
    if (metaphor) return `${metaphor} in ${motion.toLowerCase()} motion`;
    const actionMap: Record<string, string> = {
      Introduce: 'emerging appearing revealing',
      Explain: 'unfolding demonstrating',
      Reveal: 'transforming unveiling',
      Evidence: 'showing proving presenting',
      Emotion: 'expressing emoting',
      Reflection: 'contemplating pausing',
      Result: 'culminating resolving',
    };
    const action = actionMap[purpose] || 'moving';
    return `${action} ${motion.toLowerCase()}`;
  }

  private buildLightingKeyword(lighting: string, emotion: string): string {
    return `${lighting} ${emotion.toLowerCase()} cinematic lighting`;
  }

  private buildAlternativeKeyword(metaphor: string, category: string, shotType: string): string {
    if (metaphor) return `${metaphor} alternative interpretation`;
    return `${category.toLowerCase()} ${shotType.toLowerCase()} alternative composition`;
  }

  // ── Backup concepts (always 5, never stop at first) ────────────────────────

  private generateBackupConcepts(shot: StoryboardShot, keywords: SemanticKeywords): BackupConcept[] {
    const shotType = shot.camera.shotType;
    const purpose = shot.purpose;
    const emotion = shot.emotion;

    const concepts: BackupConcept[] = [
      {
        concept: `Visual variation on ${keywords.primary}`,
        searchQuery: `${keywords.primary} ${keywords.alternative}`,
        confidence: 0.85,
        reasoning: `Primary concept with alternative visual treatment — maintains meaning while diversifying composition`,
      },
      {
        concept: `${emotion} interpretation of ${keywords.metaphor}`,
        searchQuery: `${keywords.emotion} ${keywords.metaphor}`,
        confidence: 0.78,
        reasoning: `Concept re-imagined through ${emotion} emotional lens — different mood, same meaning`,
      },
      {
        concept: `Close detail: ${keywords.object}`,
        searchQuery: `macro detail ${keywords.object}`,
        confidence: 0.72,
        reasoning: `Tighter framing on the core object isolates meaning — works when wide context fails to communicate`,
      },
      {
        concept: `Dynamic action: ${keywords.action}`,
        searchQuery: `${keywords.action} ${keywords.environment}`,
        confidence: 0.68,
        reasoning: `Action-driven take — shifting from static composition to motion emphasizes the process`,
      },
      {
        concept: `Abstract representation of ${purpose}`,
        searchQuery: `abstract ${purpose} ${shotType} visualization minimal`,
        confidence: 0.62,
        reasoning: `Abstract fallback removes literal interpretation — pure visual emotion communicates when concrete fails`,
      },
    ];

    return concepts;
  }

  // ── Asset type determination (video-first) ─────────────────────────────────

  private determinePrimaryAsset(
    shot: StoryboardShot,
    scene: StoryboardScene
  ): AssetAssignment {
    const shotType = shot.camera.shotType.toLowerCase();
    const purpose = shot.purpose.toLowerCase();
    const emotion = shot.emotion.toLowerCase();
    const motion = shot.motion.toLowerCase();

    const scores = [
      { type: 'real_footage' as AssetType, score: this.scoreRealFootage(shotType, purpose, motion), priority: 1 },
      { type: 'local_footage' as AssetType, score: this.scoreLocalFootage(shotType, purpose, emotion), priority: 2 },
      { type: 'stock_footage' as AssetType, score: this.scoreStockFootage(shotType, purpose, emotion), priority: 3 },
      { type: 'ai_video' as AssetType, score: this.scoreAIVideo(shotType, purpose, emotion), priority: 4 },
      { type: 'motion_graphic' as AssetType, score: this.scoreMotionGraphic(shotType, purpose, emotion), priority: 5 },
      { type: 'diagram' as AssetType, score: this.scoreDiagram(shotType, purpose), priority: 6 },
      { type: 'stop_motion' as AssetType, score: this.scoreStopMotion(shotType, purpose, emotion), priority: 7 },
      { type: 'ai_image' as AssetType, score: this.scoreAIImage(), priority: 8 },
    ];

    const best = scores.reduce((a, b) => {
      if (a.score !== b.score) return a.score > b.score ? a : b;
      return a.priority < b.priority ? a : b;
    });

    const keywords = this.keywordForAsset(best.type, shot, scene);

    return {
      assetType: best.type,
      searchKeyword: keywords,
      width: undefined,
      height: undefined,
      confidence: Math.round(best.score * 100) / 100,
      reasoning: this.reasoningForAsset(best.type, keywords, shot),
    };
  }

  // Video-first scoring: ai_video and motion_graphic get bonuses
  private scoreRealFootage(shotType: string, _purpose: string, motion: string): number {
    const isWide = /wide|establishing/.test(shotType);
    const hasMovement = /dolly|track|pan|tilt/.test(motion);
    let score = 0.35;
    if (isWide) score += 0.4;
    if (hasMovement) score += 0.15;
    return Math.min(score, 0.92);
  }

  private scoreLocalFootage(shotType: string, purpose: string, _emotion: string): number {
    const isMedium = /medium|american/.test(shotType);
    const isPersonal = /interaction|body|subject|engage/.test(purpose);
    let score = 0.25;
    if (isMedium) score += 0.3;
    if (isPersonal) score += 0.25;
    return Math.min(score, 0.85);
  }

  private scoreStockFootage(shotType: string, _purpose: string, emotion: string): number {
    const isGeneric = /wide|medium/.test(shotType);
    const isNeutral = /neutral|calm|balanced/.test(emotion);
    let score = 0.3;
    if (isGeneric) score += 0.2;
    if (isNeutral) score += 0.15;
    return Math.min(score, 0.8);
  }

  private scoreAIVideo(shotType: string, purpose: string, emotion: string): number {
    const isMetaphor = /reveal|metaphor|insight|abstract|transition/.test(purpose);
    const isDramatic = /intense|dramatic|surreal|dreamlike|wonder|curiosity/.test(emotion);
    const isClose = /close_up|extreme|macro|insert/.test(shotType);
    let score = 0.3;
    if (isMetaphor) score += 0.3;
    if (isDramatic) score += 0.15;
    if (isClose) score += 0.1;
    return Math.min(score, 0.88);
  }

  private scoreMotionGraphic(_shotType: string, purpose: string, emotion: string): number {
    const isAbstract = /emotion|explain|reveal|insight/.test(purpose);
    const isTech = /technology|future|digital|complex|abstract/.test(emotion);
    let score = 0.25;
    if (isAbstract) score += 0.3;
    if (isTech) score += 0.2;
    return Math.min(score, 0.85);
  }

  private scoreDiagram(_shotType: string, purpose: string): number {
    const isExplanatory = /explain|demonstrate|illustrate|evidence/.test(purpose);
    let score = 0.15;
    if (isExplanatory) score += 0.35;
    return Math.min(score, 0.8);
  }

  private scoreStopMotion(_shotType: string, _purpose: string, emotion: string): number {
    const isWhimsical = /whimsical|playful|dream|fantasy|reflect/.test(emotion);
    let score = 0.1;
    if (isWhimsical) score += 0.3;
    return Math.min(score, 0.7);
  }

  private scoreAIImage(): number {
    return 0.25;
  }

  // ── Keyword generation from visual meaning ─────────────────────────────────

  private keywordForAsset(assetType: AssetType, shot: StoryboardShot, _scene: StoryboardScene): string {
    const shotType = shot.camera.shotType;
    const emotion = shot.emotion;
    const motion = shot.motion;
    const lighting = shot.lighting.setup;
    const purpose = shot.purpose;

    switch (assetType) {
      case 'real_footage':
      case 'local_footage':
      case 'stock_footage':
        return `${shotType} ${motion} ${emotion} ${purpose}`;
      case 'ai_video':
        return `cinematic ${shotType} ${emotion} ${purpose} ${lighting}`;
      case 'motion_graphic':
        return `animated ${shotType} ${purpose} ${emotion}`;
      case 'diagram':
        return `illustrated diagram ${purpose} ${shotType}`;
      case 'stop_motion':
        return `stop motion ${purpose} ${emotion}`;
      case 'ai_image':
        return `${shotType} ${emotion} ${purpose}`;
    }
  }

  private reasoningForAsset(assetType: AssetType, keyword: string, shot: StoryboardShot): string {
    const purpose = shot.purpose;
    const shotType = shot.camera.shotType;

    const reasons: Record<AssetType, string> = {
      real_footage: `Real footage best captures ${purpose} in ${shotType}. Search: "${keyword}"`,
      local_footage: `Local footage suitable for ${shotType} — ${purpose} context available on-site. Search: "${keyword}"`,
      stock_footage: `Stock footage sufficient for ${shotType} ${purpose}. Search: "${keyword}"`,
      ai_video: `AI video selected — ${purpose} requires custom visual generation impossible to capture practically. Search: "${keyword}"`,
      motion_graphic: `Motion graphic chosen — ${purpose} benefits from animated visual explanation. Search: "${keyword}"`,
      diagram: `Diagram suitable for ${purpose} — complex relationship needs structural visualization. Search: "${keyword}"`,
      stop_motion: `Stop motion for ${purpose} — tactile animation adds artistic impact. Search: "${keyword}"`,
      ai_image: `AI image as fallback for ${shotType} — ${purpose}. No suitable video source. Search: "${keyword}"`,
    };

    return reasons[assetType] || `${assetType} selected for ${shotType} ${purpose}. Search: "${keyword}"`;
  }

  // ── Selection criteria scoring ───────────────────────────────────────────

  private applySelectionCriteria(
    asset: AssetAssignment,
    shot: StoryboardShot,
    _scene: StoryboardScene,
    analysis: ParagraphVisualAnalysis | null
  ): void {
    const shotType = shot.camera.shotType;
    const emotion = shot.emotion;
    const purpose = shot.purpose;
    const metaphor = analysis?.step6?.label || '';

    let conceptScore = 0.5;
    if (metaphor && /reveal|explain|insight/.test(purpose)) conceptScore += 0.3;
    if (analysis?.step6?.totalScore && analysis.step6.totalScore > 7) conceptScore += 0.1;
    asset.conceptMatch = Math.round(Math.min(conceptScore, 1) * 100) / 100;

    const emotionScore = this.scoreEmotionMatch(asset.assetType, emotion);
    asset.emotionMatch = Math.round(emotionScore * 100) / 100;

    const continuityScore = this.scoreVisualContinuity(asset.assetType, shotType, conceptScore);
    asset.visualContinuity = Math.round(continuityScore * 100) / 100;

    const feasibilityScore = this.scoreProductionFeasibility(asset.assetType, conceptScore);
    asset.productionFeasibility = Math.round(feasibilityScore * 100) / 100;
  }

  private scoreEmotionMatch(assetType: AssetType, emotion: string): number {
    const dramatic = /intense|dramatic|surreal|dreamlike|wonder|curiosity|awe|mystery/.test(emotion);
    const neutral = /neutral|calm|balanced|serene|peaceful/.test(emotion);
    const warm = /hope|joy|aspiration|inspiration|empowerment/.test(emotion);

    switch (assetType) {
      case 'ai_video':
      case 'ai_image':
        return dramatic ? 0.95 : warm ? 0.7 : 0.5;
      case 'real_footage':
      case 'local_footage':
      case 'stock_footage':
        return neutral ? 0.9 : warm ? 0.8 : 0.5;
      case 'motion_graphic':
        return warm ? 0.85 : dramatic ? 0.75 : 0.6;
      case 'diagram':
        return neutral ? 0.8 : 0.5;
      case 'stop_motion':
        return warm ? 0.85 : 0.55;
    }
  }

  private scoreVisualContinuity(assetType: AssetType, shotType: string, conceptScore: number): number {
    const closeMatch = /close_up|extreme|macro|insert/.test(shotType);
    const wideMatch = /wide|establishing/.test(shotType);
    const mediumMatch = /medium|american/.test(shotType);

    let typeBonus = 0;
    if (closeMatch && assetType === 'ai_video') typeBonus = 0.2;
    else if (wideMatch && (assetType === 'real_footage' || assetType === 'stock_footage')) typeBonus = 0.2;
    else if (mediumMatch && assetType === 'local_footage') typeBonus = 0.15;

    return Math.min(conceptScore + typeBonus, 1);
  }

  private scoreProductionFeasibility(assetType: AssetType, conceptScore: number): number {
    const base: Record<AssetType, number> = {
      real_footage: 0.85,
      local_footage: 0.9,
      stock_footage: 0.95,
      motion_graphic: 0.7,
      diagram: 0.85,
      stop_motion: 0.6,
      ai_video: 0.65,
      ai_image: 0.75,
    };
    return Math.min(base[assetType] * conceptScore + base[assetType] * 0.2, 1);
  }

  // ── Asset description generation ──────────────────────────────────────────

  private generateAssetDescription(
    asset: AssetAssignment,
    shot: StoryboardShot,
    _scene: StoryboardScene,
    analysis: ParagraphVisualAnalysis | null
  ): void {
    const shotType = shot.camera.shotType;
    const emotion = shot.emotion;
    const purpose = shot.purpose;
    const metaphor = analysis?.step6?.label || '';
    const category = analysis?.step2 || 'General';
    const subject = metaphor || `${category.toLowerCase()} concept visualization`;
    const descAction = this.buildActionKeyword(purpose, shot.motion, metaphor);
    const style = this.styleForAssetType(asset.assetType, emotion);
    const colorScheme = this.buildColorSchemeForEmotion(emotion);
    const compositionNotes = `${shotType} composition with ${shot.camera.composition.foreground || 'minimal'} foreground, ${shot.camera.composition.midground || 'main subject'} midground, ${shot.camera.composition.background || 'atmospheric'} background`;
    const lighting = `${shot.lighting.setup} ${shot.lighting.temperature} ${shot.lighting.intensity}`;
    const referenceImages = this.buildReferenceImages(metaphor, category, shotType);

    asset.assetDescription = {
      subject,
      action: descAction,
      style,
      colorScheme,
      compositionNotes,
      lighting,
      referenceImages,
    };
  }

  private styleForAssetType(assetType: AssetType, emotion: string): string {
    const dramatic = /intense|dramatic|surreal|dreamlike/.test(emotion);
    const warm = /hope|joy|aspiration|inspiration/.test(emotion);

    switch (assetType) {
      case 'ai_video':
      case 'ai_image':
        return dramatic ? 'cinematic surreal 3D render' : 'flat 2D illustration clean vector style';
      case 'real_footage':
      case 'local_footage':
      case 'stock_footage':
        return 'realistic documentary-style cinematography';
      case 'motion_graphic':
        return 'kinetic typography with animated geometric elements';
      case 'diagram':
        return 'clean infographic diagram with labeled connections';
      case 'stop_motion':
        return warm ? 'warm claymation tactile stop motion' : 'paper cutout stop motion animation';
    }
  }

  private buildColorSchemeForEmotion(emotion: string): string {
    const paletteMap: Record<string, string> = {
      hope: 'warm golden amber with soft cream highlights',
      joy: 'vibrant yellow orange with coral accents',
      curiosity: 'deep indigo violet with bright cyan highlights',
      surprise: 'electric magenta and bright gold high contrast',
      inspiration: 'warm coral and deep navy balanced',
      fear: 'cool desaturated blue gray with harsh shadows',
      tension: 'muted olive and charcoal stark contrast',
      calm: 'soft pastel blue and seafoam green',
      sadness: 'desaturated cool blue muted lavender',
      neutral: 'balanced gray scale with minimal saturation',
    };
    for (const [key, palette] of Object.entries(paletteMap)) {
      if (emotion.toLowerCase().includes(key)) return palette;
    }
    return 'balanced complementary palette with warm and cool contrast';
  }

  private buildReferenceImages(metaphor: string, _category: string, shotType: string): string[] {
    const refs: string[] = [];
    if (metaphor) {
      refs.push(`A cinematic ${shotType} shot illustrating ${metaphor}`);
    }
    refs.push(`A mood board image with matching color palette`);
    refs.push(`A ${shotType.toLowerCase()} composition example showing framing and depth`);
    if (refs.length < 3) {
      refs.push(`An abstract visualization of the core concept with minimal design`);
    }
    return refs.slice(0, 3);
  }

  // ── AI generation prompt ──────────────────────────────────────────────────

  private generateAIPrompt(
    asset: AssetAssignment,
    shot: StoryboardShot,
    _scene: StoryboardScene,
    keywords: SemanticKeywords
  ): void {
    if (asset.assetType !== 'ai_video' && asset.assetType !== 'ai_image') return;

    const shotType = shot.camera.shotType;
    const emotion = shot.emotion;
    const lighting = shot.lighting.setup;
    const purpose = shot.purpose;
    const motion = shot.motion;
    const description = shot.description || '';
    const metaphor = keywords.metaphor;
    const colorScheme = this.buildColorSchemeForEmotion(emotion);

    const detailLevel = asset.assetType === 'ai_video' ? 'Cinematic 4K video footage' : 'High resolution digital artwork';
    const cameraDirection = `${shotType} shot, ${shot.camera.angle || 'eye level'} angle, ${motion} camera motion`;
    const lightingDirection = `${lighting} lighting with ${colorScheme} color tones`;

    asset.generationPrompt =
      `${detailLevel}. Subject: ${keywords.primary}. Emotion: ${emotion}. ` +
      `Composition: ${cameraDirection}. ${lightingDirection}. ` +
      `Context: ${description}. Additional details: ${keywords.object} in ${keywords.environment}, ` +
      `with ${keywords.action} action. Style: cinematic, high contrast, emotional.`;

    asset.negativePrompt =
      `blurry, overexposed, underexposed, low resolution, grainy, ` +
      `distorted faces, unnatural anatomy, text artifacts, ` +
      `watermark, logo, signature, cartoonish, flat, ` +
      `inconsistent lighting, color bleeding, oversaturated`;

    asset.styleReference =
      `${this.styleForAssetType(asset.assetType, emotion)}, ` +
      `inspired by ${metaphor || purpose} concept, ` +
      `with ${colorScheme} palette, ` +
      `${asset.assetType === 'ai_video' ? 'smooth motion, cinematic depth of field' : 'sharp focus, detailed texture'}`;
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private findAnalysisForShot(
    _shot: StoryboardShot,
    scene: StoryboardScene,
    visualPlan: VisualPlanOutput | null
  ): ParagraphVisualAnalysis | null {
    if (!visualPlan?.analyses) return null;
    const idx = (scene.sceneNumber - 1) % visualPlan.analyses.length;
    return visualPlan.analyses[idx] || null;
  }

  private findCinematicScene(
    _shot: StoryboardShot,
    scene: StoryboardScene,
    visualPlan: VisualPlanOutput | null
  ): CinematicScene | null {
    if (!visualPlan?.scenes || visualPlan.scenes.length === 0) return null;
    const idx = (scene.sceneNumber - 1) % visualPlan.scenes.length;
    return visualPlan.scenes[idx] || null;
  }

  private buildFallbackChain(
    assetType: AssetType,
    shot: StoryboardShot,
    scene: StoryboardScene,
    _keywords: SemanticKeywords
  ): AssetAssignment[] {
    const fallbackTypes = this.fallbackMap[assetType] || [];
    return fallbackTypes.map((fallbackType, index) => {
      const degradedConfidence = Math.max(0.1, 0.9 - index * 0.12);
      const kw = this.keywordForAsset(fallbackType, shot, scene);
      return {
        assetType: fallbackType,
        searchKeyword: kw,
        width: undefined,
        height: undefined,
        confidence: Math.round(degradedConfidence * 100) / 100,
        reasoning: `Fallback ${index + 1}: ${assetType} unavailable. Switching to ${fallbackType}. Search: "${kw}"`,
      };
    });
  }

  private buildFallbackPlan(correlationId: string): AssetPlanOutput {
    return {
      projectTitle: 'Fallback',
      scenes: [],
      metadata: {
        agentId: this.id,
        agentVersion: this.version,
        generatedAt: Date.now(),
        processingTimeMs: 0,
        totalScenes: 0,
        totalShots: 0,
        assetTypeDistribution: {} as Record<AssetType, number>,
        averageConfidence: 0,
        inputStoryboardId: correlationId,
      },
    };
  }

  private async saveOutput(output: AssetPlanOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'asset_plan.json'), JSON.stringify(output, null, 2));
  }
}