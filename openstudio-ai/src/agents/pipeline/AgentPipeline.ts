import { ILogger, ConsoleLogger, LogLevel } from '../../core/logger';
import { ExecutiveProducer, ExecutiveProducerInput, ExecutiveProducerOutput } from '../implementations/ExecutiveProducer';
import { ResearchAgent, ResearchInput, ResearchOutput } from '../implementations/ResearchAgent';
import { ScriptAgent, ScriptInput, ScriptOutput } from '../implementations/ScriptAgent';
import { NarrativeEngine, NarrativeInput, NarrativeOutput } from '../implementations/NarrativeEngine';
import { CreativeDirectorEngine, CreativeDirectorInput, CreativeDirectionOutput } from '../implementations/CreativeDirectorEngine';
import { VisualReasoningEngine, VisualReasoningInput, VisualPlanOutput } from '../implementations/VisualReasoningEngine';
import { StoryboardEngine, StoryboardInput, StoryboardOutput } from '../implementations/StoryboardEngine';
import { AssetDirector, AssetPlanOutput } from '../implementations/AssetDirector';
import { IAgentContext } from '../contracts/IAgentContext';
import { IEventBus, EventBus } from '../../core/event-bus';
import { JSON } from '../../core/types';
import { CategoryDetector } from '../categories/CategoryDetector';
import { ContentCategory } from '../categories/types';
import { EventEmitter } from 'events';
import * as fs from 'fs';
import * as path from 'path';

export type PipelineStage = 'executive_producer' | 'research' | 'script' | 'narrative' | 'creative_direction' | 'visual_plan' | 'storyboard' | 'asset_plan';

export interface PipelineConfig {
  topic: string;
  targetLanguage?: string;
  keywords?: string[];
  targetAudience?: string;
  contentType?: string;
  /** Kategori konten terdeteksi/eksplisit (mis. analytical_insight, book_review). */
  contentCategory?: string;
  videoStyle?: string;
  outputDir?: string;
  structureType?: 'three_act' | 'hero_journey' | 'problem_solution' | 'educational_flow' | 'freytag';
  tone?: string;
  duration?: number;
}

export interface PipelineResult {
  correlationId: string;
  stages: Record<PipelineStage, boolean>;
  executiveProducer: ExecutiveProducerOutput | null;
  research: ResearchOutput | null;
  script: ScriptOutput | null;
  narrative: NarrativeOutput | null;
  creativeDirection: CreativeDirectionOutput | null;
  visualPlan: VisualPlanOutput | null;
  storyboard: StoryboardOutput | null;
  assetPlan: AssetPlanOutput | null;
  errors: string[];
}

export class AgentPipeline {
  private readonly logger: ILogger;
  private readonly eventBus: IEventBus;
  private readonly emitter = new EventEmitter();

  constructor(logger?: ILogger, eventBus?: IEventBus) {
    this.logger = logger || new ConsoleLogger(LogLevel.DEBUG);
    this.eventBus = eventBus || new EventBus();
  }

  public onStageComplete(callback: (stage: PipelineStage, result: JSON) => void): void {
    this.emitter.on('stage:complete', callback);
  }

  public onError(callback: (stage: PipelineStage, error: string) => void): void {
    this.emitter.on('stage:error', callback);
  }

  public async run(config: PipelineConfig): Promise<PipelineResult> {
    const correlationId = `pipeline_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    // Deteksi kategori konten (auto-detect + override) — mengubah logika seluruh pipeline.
    const detector = new CategoryDetector();
    const category: ContentCategory = await detector.resolve(
      config.topic,
      config.targetLanguage || 'id',
      config.contentCategory || config.contentType,
    );
    const contentCategory = category.id;
    this.logger.info(`Kategori konten terdeteksi: ${category.label} (${contentCategory})`, { correlationId });

    const errors: string[] = [];
    const stages: Record<PipelineStage, boolean> = {
      executive_producer: false,
      research: false,
      script: false,
      narrative: false,
      creative_direction: false,
      visual_plan: false,
      storyboard: false,
      asset_plan: false,
    };

    const outputDir = config.outputDir || 'output';

    this.logger.info(`Starting pipeline: ${config.topic}`, { correlationId });

    const baseContext: Partial<IAgentContext> = {
      agentId: 'pipeline',
      correlationId,
      eventBus: this.eventBus,
      logger: this.logger.child({ correlationId }),
      config: { outputDir } as JSON,
      metadata: {},
      sendMessage: async () => {},
      getState: async () => null,
      setState: async () => {},
    };

    let executiveProducer: ExecutiveProducerOutput | null = null;
    let research: ResearchOutput | null = null;
    let script: ScriptOutput | null = null;
    let narrative: NarrativeOutput | null = null;
    let creativeDirection: CreativeDirectionOutput | null = null;
    let visualPlan: VisualPlanOutput | null = null;
    let storyboard: StoryboardOutput | null = null;
    let assetPlan: AssetPlanOutput | null = null;

    // Stage 0: Executive Producer — project planning & validation
    try {
      this.logger.info('Stage 0/8: Executive Producer');
      const ep = new ExecutiveProducer();
      await ep.initialize(baseContext as IAgentContext);
      const epInput: ExecutiveProducerInput = {
        topic: config.topic,
        targetLanguage: config.targetLanguage || 'id',
        videoDuration: config.duration || 300,
        audience: config.targetAudience || 'general',
        videoStyle: config.contentType || 'educational',
        contentCategory,
      };
      const epResult = await ep.execute(epInput as unknown as JSON, correlationId);
      if (epResult.isFailure) throw new Error(`Executive Producer failed: ${epResult.error}`);
      executiveProducer = epResult.value as unknown as ExecutiveProducerOutput;
      stages.executive_producer = true;
      this.emitter.emit('stage:complete', 'executive_producer', executiveProducer);
      this.logger.info('Executive Producer complete', {
        duration: executiveProducer.videoDuration,
        words: executiveProducer.narrationEstimate.totalWords,
        stages: executiveProducer.stages.length,
      });
    } catch (e) {
      errors.push(`ExecutiveProducer: ${e instanceof Error ? e.message : String(e)}`);
      this.emitter.emit('stage:error', 'executive_producer', String(e));
    }

    try {
      this.logger.info('Stage 1/8: Research Agent');
      const researchAgent = new ResearchAgent();
      await researchAgent.initialize(baseContext as IAgentContext);
      const researchInput: ResearchInput = {
        topic: config.topic,
        keywords: config.keywords,
        targetAudience: config.targetAudience,
        contentType: config.contentType || category.contentType,
        contentCategory,
        targetLanguage: config.targetLanguage,
        videoDuration: config.duration,
      };
      const researchResult = await researchAgent.execute(researchInput as unknown as JSON, correlationId);
      if (researchResult.isFailure) throw new Error(`Research failed: ${researchResult.error}`);
      research = researchResult.value as unknown as ResearchOutput;
      stages.research = true;
      this.emitter.emit('stage:complete', 'research', research);
      this.logger.info('Research complete', { points: research.keyPoints.length, facts: research.metadata.totalFacts });
    } catch (e) {
      errors.push(`Research: ${e instanceof Error ? e.message : String(e)}`);
      this.emitter.emit('stage:error', 'research', String(e));
    }

    try {
      this.logger.info('Stage 2/8: Script Agent');
      const scriptAgent = new ScriptAgent();
      await scriptAgent.initialize(baseContext as IAgentContext);
      const scriptInput: ScriptInput = {
        research: research!,
        tone: config.tone,
        targetDuration: config.duration,
        language: config.targetLanguage || 'id',
        contentCategory,
      };
      const scriptResult = await scriptAgent.execute(scriptInput as unknown as JSON, correlationId);
      if (scriptResult.isFailure) throw new Error(`Script failed: ${scriptResult.error}`);
      script = scriptResult.value as unknown as ScriptOutput;
      stages.script = true;
      this.emitter.emit('stage:complete', 'script', script);
      this.logger.info('Script complete', { words: script.wordCount, sections: script.sections.length });
    } catch (e) {
      errors.push(`Script: ${e instanceof Error ? e.message : String(e)}`);
      this.emitter.emit('stage:error', 'script', String(e));
    }

    try {
      this.logger.info('Stage 3/8: Narrative Engine');
      const narrativeEngine = new NarrativeEngine();
      await narrativeEngine.initialize(baseContext as IAgentContext);
      const narrativeInput: NarrativeInput = {
        script: script!,
        structureType: config.structureType,
        contentCategory,
      };
      const narrativeResult = await narrativeEngine.execute(narrativeInput as unknown as JSON, correlationId);
      if (narrativeResult.isFailure) throw new Error(`Narrative failed: ${narrativeResult.error}`);
      narrative = narrativeResult.value as unknown as NarrativeOutput;
      stages.narrative = true;
      this.emitter.emit('stage:complete', 'narrative', narrative);
      this.logger.info('Narrative complete', { beats: narrative.beats.length });
    } catch (e) {
      errors.push(`Narrative: ${e instanceof Error ? e.message : String(e)}`);
      this.emitter.emit('stage:error', 'narrative', String(e));
    }

    try {
      this.logger.info('Stage 4/8: Creative Director Engine');
      const creativeDirector = new CreativeDirectorEngine();
      await creativeDirector.initialize(baseContext as IAgentContext);
      const creativeInput: CreativeDirectorInput = {
        narrative: narrative!,
        visualStyle: config.videoStyle,
        contentCategory,
      };
      const creativeResult = await creativeDirector.execute(creativeInput as unknown as JSON, correlationId);
      if (creativeResult.isFailure) throw new Error(`Creative direction failed: ${creativeResult.error}`);
      creativeDirection = creativeResult.value as unknown as CreativeDirectionOutput;
      stages.creative_direction = true;
      this.emitter.emit('stage:complete', 'creative_direction', creativeDirection);
      this.logger.info('Creative direction complete', { beats: creativeDirection.beatDirections.length });
    } catch (e) {
      errors.push(`CreativeDirection: ${e instanceof Error ? e.message : String(e)}`);
      this.emitter.emit('stage:error', 'creative_direction', String(e));
    }

    try {
      this.logger.info('Stage 5/8: Visual Reasoning Engine');
      const visualEngine = new VisualReasoningEngine();
      await visualEngine.initialize(baseContext as IAgentContext);
      const visualInput: VisualReasoningInput = {
        creativeDirection: creativeDirection!,
        script: script!,
        duration: config.duration || creativeDirection?.metadata.processingTimeMs,
        contentCategory,
      };
      const visualResult = await visualEngine.execute(visualInput as unknown as JSON, correlationId);
      if (visualResult.isFailure) throw new Error(`Visual plan failed: ${visualResult.error}`);
      visualPlan = visualResult.value as unknown as VisualPlanOutput;
      stages.visual_plan = true;
      this.emitter.emit('stage:complete', 'visual_plan', visualPlan);
      this.logger.info('Visual plan complete', { scenes: visualPlan.scenes.length, shots: visualPlan.shotCount });
    } catch (e) {
      errors.push(`VisualPlan: ${e instanceof Error ? e.message : String(e)}`);
      this.emitter.emit('stage:error', 'visual_plan', String(e));
    }

    try {
      this.logger.info('Stage 6/8: Storyboard Engine');
      const storyboardEngine = new StoryboardEngine();
      await storyboardEngine.initialize(baseContext as IAgentContext);
      const storyboardInput: StoryboardInput = {
        visualPlan: visualPlan!,
        targetDuration: config.duration,
        shotsPerNarrationMin: 2,
        shotsPerNarrationMax: 8,
      };
      const storyboardResult = await storyboardEngine.execute(storyboardInput as unknown as JSON, correlationId);
      if (storyboardResult.isFailure) throw new Error(`Storyboard failed: ${storyboardResult.error}`);
      storyboard = storyboardResult.value as unknown as StoryboardOutput;
      stages.storyboard = true;
      this.emitter.emit('stage:complete', 'storyboard', storyboard);
      this.logger.info('Storyboard complete', { scenes: storyboard.scenes.length, shots: storyboard.metadata.totalShots, totalDuration: storyboard.metadata.totalDuration });
    } catch (e) {
      errors.push(`Storyboard: ${e instanceof Error ? e.message : String(e)}`);
      this.emitter.emit('stage:error', 'storyboard', String(e));
    }

    try {
      this.logger.info('Stage 7/8: Asset Director');
      const assetDirector = new AssetDirector();
      await assetDirector.initialize(baseContext as IAgentContext);
      const assetResult = await assetDirector.execute(storyboard as unknown as JSON, correlationId);
      if (assetResult.isFailure) throw new Error(`Asset plan failed: ${assetResult.error}`);
      assetPlan = assetResult.value as unknown as AssetPlanOutput;
      stages.asset_plan = true;
      this.emitter.emit('stage:complete', 'asset_plan', assetPlan);
      const dist = assetPlan.metadata.assetTypeDistribution;
      this.logger.info('Asset plan complete', {
        shots: assetPlan.metadata.totalShots,
        avgConfidence: assetPlan.metadata.averageConfidence,
        distribution: Object.entries(dist).filter(([, c]) => c > 0).map(([t, c]) => `${t}=${c}`).join(', '),
      });
    } catch (e) {
      errors.push(`AssetPlan: ${e instanceof Error ? e.message : String(e)}`);
      this.emitter.emit('stage:error', 'asset_plan', String(e));
    }

    const allComplete = Object.values(stages).every(Boolean);
    if (allComplete) {
      await this.generateSummary(executiveProducer!, script!, narrative!, creativeDirection!, visualPlan!, storyboard!, assetPlan!, research!, outputDir, correlationId);
    }

    this.logger.info(`Pipeline ${allComplete ? 'completed' : 'partially completed'}`, {
      correlationId,
      stagesCompleted: Object.entries(stages).filter(([, v]) => v).map(([k]) => k).join(', '),
      errors: errors.length,
    });

    return { correlationId, stages, executiveProducer, research, script, narrative, creativeDirection, visualPlan, storyboard, assetPlan, errors };
  }

  private async generateSummary(
    ep: ExecutiveProducerOutput,
    script: ScriptOutput,
    narrative: NarrativeOutput,
    creativeDirection: CreativeDirectionOutput,
    visualPlan: VisualPlanOutput,
    storyboard: StoryboardOutput,
    assetPlan: AssetPlanOutput,
    research: ResearchOutput,
    outputDir: string,
    correlationId: string
  ): Promise<void> {
    const summary = {
      pipelineSummary: {
        projectId: ep.projectId,
        projectGoal: ep.projectGoal,
        title: script.title,
        seoTitle: script.seoOptimizedTitle,
        topic: research.topic,
        targetLanguage: ep.targetLanguage,
        contentType: research.contentType,
        targetAudience: research.targetAudience,
        productionStages: ep.stages,
        narrationEstimate: ep.narrationEstimate,
        productionPlan: ep.productionPlan,
        totalWordCount: script.wordCount,
        estimatedDuration: script.estimatedDuration,
        narrativeStructure: narrative.structureType,
        dominantEmotion: creativeDirection.moodBoard.dominantEmotion,
        visualStyle: creativeDirection.visualStyle.motionLanguage,
        musicGenre: creativeDirection.musicDirection.genre,
        totalScenes: visualPlan.scenes.length,
        totalShots: visualPlan.shotCount,
        resolution: visualPlan.technicalSpecs.resolution,
        frameRate: visualPlan.technicalSpecs.frameRate,
        storyboardScenes: storyboard.scenes.length,
        storyboardShots: storyboard.metadata.totalShots,
        storyboardDuration: storyboard.metadata.totalDuration,
        overallDiversityScore: storyboard.metadata.overallDiversityScore,
        overallPacingRhythm: storyboard.metadata.overallPacingRhythm,
        assetShots: assetPlan.metadata.totalShots,
        averageAssetConfidence: assetPlan.metadata.averageConfidence,
        assetDistribution: assetPlan.metadata.assetTypeDistribution,
      },
      generatedAt: Date.now(),
      pipelineId: correlationId,
    };

    const dir = path.join(outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'pipeline_summary.json'), JSON.stringify(summary, null, 2));
  }
}
