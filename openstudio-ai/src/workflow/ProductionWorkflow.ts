import { IWorkflow, IWorkflowEdge } from './contracts/IWorkflow';
import { IWorkflowNode } from './contracts/IWorkflowNode';
import { JSON, Timestamp } from '../core/types';
import { AgentWorkflowNode } from './nodes/AgentWorkflowNode';
import { ExecutiveProducer } from '../agents/implementations/ExecutiveProducer';
import { ResearchAgent } from '../agents/implementations/ResearchAgent';
import { ScriptAgent } from '../agents/implementations/ScriptAgent';
import { PronunciationTranscriber } from '../agents/implementations/PronunciationTranscriber';
import { TTSGenerator } from '../agents/implementations/TTSGenerator';
import { NarrativeEngine } from '../agents/implementations/NarrativeEngine';
import { CreativeDirectorEngine } from '../agents/implementations/CreativeDirectorEngine';
import { VisualReasoningEngine } from '../agents/implementations/VisualReasoningEngine';
import { StoryboardEngine } from '../agents/implementations/StoryboardEngine';
import { AssetDirector } from '../agents/implementations/AssetDirector';
import { VideoComposer } from '../agents/implementations/VideoComposer';
import { RenderingEngine } from '../agents/implementations/RenderingEngine';
import { QualityControlEngine } from '../agents/implementations/QualityControlEngine';
import { PublishingEngine } from '../agents/implementations/PublishingEngine';
import { CategoryDetector } from '../agents/categories/CategoryDetector';
import { getCategory } from '../agents/categories/types';
import * as path from 'path';

export interface ProductionConfig {
  topic: string;
  targetLanguage?: string;
  keywords?: string[];
  targetAudience?: string;
  contentType?: string;
  /** Kategori konten terdeteksi/eksplisit (mis. analytical_insight, book_review). Menggantikan logika per-topik. */
  contentCategory?: string;
  videoStyle?: string;
  structureType?: string;
  tone?: string;
  duration?: number;
  /** Format video: 'short' (vertikal 9:16, <60s) atau 'standard' (16:9). Default 'standard'. */
  videoType?: string;
  outputDir?: string;
  [key: string]: unknown;
}

export class ProductionWorkflow implements IWorkflow {
  readonly id = 'production_pipeline';
  readonly name = 'Full Production Pipeline';
  readonly description = 'End-to-end video production from research to publishing';
  readonly version = '3.0.0';
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
  readonly status = 'pending' as const;
  readonly metadata: JSON;

  public readonly nodes: IWorkflowNode[];
  public readonly edges: IWorkflowEdge[];

  constructor(config: ProductionConfig) {
    this.createdAt = Date.now();
    this.updatedAt = Date.now();
    this.metadata = { config, pipelineVersion: '3.0.0', createdAt: this.createdAt } as unknown as JSON;

    const toJson = (v: unknown): JSON => v as unknown as JSON;
    const storeOutput = (agentId: string) => async (result: JSON, ctx: { setData: (k: string, v: JSON) => Promise<void> }) => {
      await ctx.setData(`agent_${agentId}_output`, result);
    };

    const epNode = new AgentWorkflowNode({
      agent: new ExecutiveProducer(),
      inputMapper: async (ctx) => {
        const detector = new CategoryDetector();
        const categoryId = await detector.detect(
          config.topic,
          config.targetLanguage || 'id',
          config.contentCategory || config.contentType,
        );
        await ctx.setGlobal('contentCategory', categoryId as unknown as JSON);
        return {
          topic: config.topic,
          targetLanguage: config.targetLanguage || 'id',
          videoDuration: config.duration || 300,
          audience: config.targetAudience || 'general',
          videoStyle: config.contentType || 'educational',
          contentCategory: categoryId,
          videoType: config.videoType || 'standard',
        };
      },
      outputHandler: async (result, ctx) => {
        const r = result as Record<string, unknown>;
        if (r.projectId) await ctx.setGlobal('projectId', toJson(r.projectId as string));
        const narration = r.narrationEstimate as Record<string, unknown> | undefined;
        if (narration?.durationSeconds) {
          await ctx.setData('effectiveDuration', toJson(narration.durationSeconds as number));
        } else {
          await ctx.setData('effectiveDuration', toJson(config.duration || 300));
        }
        await ctx.setData('agent_executive-producer_output', result);
      },
    });

    const researchNode = new AgentWorkflowNode({
      agent: new ResearchAgent(),
      inputMapper: async (ctx) => {
        const categoryId = (await ctx.getGlobal('contentCategory')) as unknown as string
          || config.contentCategory || config.contentType || 'general';
        const category = getCategory(categoryId);
        return {
          topic: config.topic,
          keywords: config.keywords,
          targetAudience: config.targetAudience,
          contentType: config.contentType || category.contentType,
          contentCategory: categoryId,
          targetLanguage: config.targetLanguage,
          videoDuration: config.duration,
        };
      },
      outputHandler: storeOutput('research-agent'),
    });

    const scriptNode = new AgentWorkflowNode({
      agent: new ScriptAgent(),
      inputMapper: async (ctx) => ({
        research: (await ctx.getData('agent_research-agent_output')) || {},
        tone: config.tone,
        targetDuration: config.duration,
        language: config.targetLanguage || 'id',
        contentCategory: (await ctx.getGlobal('contentCategory')) as unknown as string || config.contentCategory,
      }),
      outputHandler: storeOutput('script-agent'),
    });

    const pronunciationNode = new AgentWorkflowNode({
      agent: new PronunciationTranscriber(),
      inputMapper: async (ctx) => ({
        script: (await ctx.getData('agent_script-agent_output')) || {},
        customOverrides: undefined,
      }),
      outputHandler: storeOutput('pronunciation-transcriber'),
    });

    const ttsNode = new AgentWorkflowNode({
      agent: new TTSGenerator(),
      inputMapper: async (ctx) => {
        const pronData = await ctx.getData('agent_pronunciation-transcriber_output');
        const pronRecord = pronData as Record<string, unknown> | null;
        const normalizedScript = pronRecord?.normalizedScript as Record<string, unknown> | undefined;
        const fullScript = (normalizedScript?.fullScript as string) || '';
        return {
          text: fullScript,
          language: config.targetLanguage || 'id',
        };
      },
      outputHandler: storeOutput('tts-generator'),
    });

    const narrativeNode = new AgentWorkflowNode({
      agent: new NarrativeEngine(),
      inputMapper: async (ctx) => {
        const pronData = await ctx.getData('agent_pronunciation-transcriber_output');
        const pronRecord = pronData as Record<string, unknown> | null;
        const scriptData = await ctx.getData('agent_script-agent_output');
        const scriptRecord = scriptData as Record<string, unknown> | null;
        return {
          script: (pronRecord?.normalizedScript as Record<string, unknown>) || scriptRecord || {},
          structureType: config.structureType,
          contentCategory: (await ctx.getGlobal('contentCategory')) as unknown as string || config.contentCategory,
        };
      },
      outputHandler: storeOutput('narrative-engine'),
    });

    const creativeNode = new AgentWorkflowNode({
      agent: new CreativeDirectorEngine(),
      inputMapper: async (ctx) => {
        const narrData = await ctx.getData('agent_narrative-engine_output');
        const narrRecord = narrData as Record<string, unknown> | null;
        return {
          narrative: narrRecord || {},
          visualStyle: config.videoStyle,
          contentCategory: (await ctx.getGlobal('contentCategory')) as unknown as string || config.contentCategory,
        };
      },
      outputHandler: storeOutput('creative-director-engine'),
    });

    const visualNode = new AgentWorkflowNode({
      agent: new VisualReasoningEngine(),
      inputMapper: async (ctx) => {
        const cdData = await ctx.getData('agent_creative-director-engine_output');
        const pronData = await ctx.getData('agent_pronunciation-transcriber_output');
        const pronRecord = pronData as Record<string, unknown> | null;
        const contentCategory =
          (await ctx.getGlobal('contentCategory')) as unknown as string ||
          config.contentCategory || config.contentType || 'general';
        return {
          creativeDirection: (cdData as Record<string, unknown>) || {},
          script: pronRecord?.normalizedScript || pronRecord || {},
          duration: config.duration,
          contentCategory,
          videoType: config.videoType || 'standard',
        };
      },
      outputHandler: storeOutput('visual-reasoning-engine'),
    });

    const storyboardNode = new AgentWorkflowNode({
      agent: new StoryboardEngine(),
      inputMapper: async (ctx) => ({
        visualPlan: (await ctx.getData('agent_visual-reasoning-engine_output')) || {},
        targetDuration: config.duration,
        shotsPerNarrationMin: 2,
        shotsPerNarrationMax: 8,
      }),
      outputHandler: storeOutput('storyboard-engine'),
    });

    const assetNode = new AgentWorkflowNode({
      agent: new AssetDirector(),
      inputMapper: async (ctx) => (await ctx.getData('agent_storyboard-engine_output')) || {},
      outputHandler: storeOutput('asset-director'),
    });

    const composerNode = new AgentWorkflowNode({
      agent: new VideoComposer(),
      inputMapper: async (ctx) => {
        const ttsData = await ctx.getData('agent_tts-generator_output');
        const ttsRecord = ttsData as Record<string, unknown> | null;
        return {
          storyboard: (await ctx.getData('agent_storyboard-engine_output')) || {},
          assetPlan: (await ctx.getData('agent_asset-director_output')) || {},
          voicePath: (ttsRecord?.voicePath as string) || '',
          subtitlePath: (ttsRecord?.subtitlePath as string) || '',
          resolution: (await ctx.getData('agent_executive-producer_output'))?.resolution as { width: number; height: number } | undefined,
          videoType: config.videoType || 'standard',
        };
      },
      outputHandler: storeOutput('video-composer'),
    });

    const renderNode = new AgentWorkflowNode({
      agent: new RenderingEngine(),
      inputMapper: async (ctx) => {
        const ttsData = await ctx.getData('agent_tts-generator_output');
        const ttsRecord = ttsData as Record<string, unknown> | null;
        const outputDir = path.resolve(config.outputDir || 'output');
        const correlationId = ctx.executionId || '';
        return {
          timelinePath: path.join(outputDir, correlationId, 'timeline.json'),
          voicePath: (ttsRecord?.voicePath as string) || '',
          scriptPath: '',
          musicPath: '',
          videoType: config.videoType || 'standard',
        };
      },
      outputHandler: storeOutput('rendering-engine'),
    });

    const qcNode = new AgentWorkflowNode({
      agent: new QualityControlEngine(),
      inputMapper: async (ctx) => {
        const renderData = await ctx.getData('agent_rendering-engine_output');
        const renderRecord = renderData as Record<string, unknown> | null;
        const outputDir = path.resolve(config.outputDir || 'output');
        const correlationId = ctx.executionId || '';
        return {
          timelinePath: path.join(outputDir, correlationId, 'timeline.json'),
          videoPath: (renderRecord?.outputPath as string) || path.join(outputDir, correlationId, 'final_video.mp4'),
          assetPlanPath: path.join(outputDir, correlationId, 'asset_plan.json'),
          scriptPath: path.join(outputDir, correlationId, 'script.json'),
        };
      },
      outputHandler: storeOutput('quality-control-engine'),
    });

    const publishNode = new AgentWorkflowNode({
      agent: new PublishingEngine(),
      inputMapper: async (ctx) => {
        const renderData = await ctx.getData('agent_rendering-engine_output');
        const renderRecord = renderData as Record<string, unknown> | null;
        const outputDir = path.resolve(config.outputDir || 'output');
        const correlationId = ctx.executionId || '';
        return {
          storyboardPath: path.join(outputDir, correlationId, 'storyboard.json'),
          assetPlanPath: path.join(outputDir, correlationId, 'asset_plan.json'),
          timelinePath: path.join(outputDir, correlationId, 'timeline.json'),
          videoPath: (renderRecord?.outputPath as string) || path.join(outputDir, correlationId, 'final_video.mp4'),
          qualityControl: (await ctx.getData('agent_quality-control-engine_output')) || {},
          topic: config.topic,
          outputDir: config.outputDir || 'output',
          correlationId: ctx.executionId,
        };
      },
      outputHandler: storeOutput('publishing-engine'),
    });

    this.nodes = [
      epNode, researchNode, scriptNode, pronunciationNode, ttsNode,
      narrativeNode, creativeNode, visualNode, storyboardNode, assetNode,
      composerNode, renderNode, qcNode, publishNode,
    ];

    this.edges = [
      { sourceNodeId: epNode.id, targetNodeId: researchNode.id },
      { sourceNodeId: researchNode.id, targetNodeId: scriptNode.id },
      { sourceNodeId: scriptNode.id, targetNodeId: pronunciationNode.id },
      { sourceNodeId: pronunciationNode.id, targetNodeId: ttsNode.id },
      { sourceNodeId: ttsNode.id, targetNodeId: narrativeNode.id },
      { sourceNodeId: narrativeNode.id, targetNodeId: creativeNode.id },
      { sourceNodeId: creativeNode.id, targetNodeId: visualNode.id },
      { sourceNodeId: visualNode.id, targetNodeId: storyboardNode.id },
      { sourceNodeId: storyboardNode.id, targetNodeId: assetNode.id },
      { sourceNodeId: assetNode.id, targetNodeId: composerNode.id },
      { sourceNodeId: composerNode.id, targetNodeId: renderNode.id },
      { sourceNodeId: renderNode.id, targetNodeId: qcNode.id },
      { sourceNodeId: qcNode.id, targetNodeId: publishNode.id },
    ];
  }
}
