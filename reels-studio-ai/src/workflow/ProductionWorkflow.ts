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
import * as path from 'path';
import * as fs from 'fs';

export interface ProductionConfig {
  topic: string;
  targetLanguage?: string;
  keywords?: string[];
  targetAudience?: string;
  contentType?: string;
  /** Genre konten (facts/book/psychology/opinion/mythbust/finance). Menentukan pola riset & naskah. */
  genre?: string;
  videoStyle?: string;
  structureType?: string;
  tone?: string;
  duration?: number;
  outputDir?: string;
  platform?: string;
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

    // Clean stale cache files from previous runs
    const cacheDir = path.resolve(process.cwd(), 'cache');
    if (fs.existsSync(cacheDir)) {
      try {
        for (const f of fs.readdirSync(cacheDir)) {
          fs.unlinkSync(path.join(cacheDir, f));
        }
      } catch { /* non-fatal */ }
    }

    const toJson = (v: unknown): JSON => v as unknown as JSON;
    const storeOutput = (agentId: string) => async (result: JSON, ctx: { setData: (k: string, v: JSON) => Promise<void> }) => {
      await ctx.setData(`agent_${agentId}_output`, result);
    };

    const isFacebook = config.platform === 'facebook' || config.platform === 'reels';
    const defaultDuration = isFacebook ? 30 : 300;

    const epNode = new AgentWorkflowNode({
      agent: new ExecutiveProducer(),
      inputMapper: async () => ({
        topic: config.topic,
        targetLanguage: config.targetLanguage || 'id',
        videoDuration: config.duration || defaultDuration,
        audience: config.targetAudience || 'general',
        videoStyle: config.contentType || 'educational',
        platform: config.platform || 'youtube',
      }),
      outputHandler: async (result, ctx) => {
        const r = result as Record<string, unknown>;
        if (r.projectId) await ctx.setGlobal('projectId', toJson(r.projectId as string));
        const narration = r.narrationEstimate as Record<string, unknown> | undefined;
        if (narration?.durationSeconds) {
          await ctx.setData('effectiveDuration', toJson(narration.durationSeconds as number));
        } else {
          await ctx.setData('effectiveDuration', toJson(config.duration || defaultDuration));
        }
        await ctx.setData('agent_executive-producer_output', result);
      },
    });

    const researchNode = new AgentWorkflowNode({
      agent: new ResearchAgent(),
      inputMapper: async () => ({
        topic: config.topic,
        keywords: config.keywords,
        targetAudience: config.targetAudience,
        contentType: config.contentType,
        genre: config.genre,
        targetLanguage: config.targetLanguage,
        videoDuration: config.duration,
      }),
      outputHandler: storeOutput('research-agent'),
    });

    const scriptNode = new AgentWorkflowNode({
      agent: new ScriptAgent(),
      inputMapper: async (ctx) => ({
        research: (await ctx.getData('agent_research-agent_output')) || {},
        tone: config.tone,
        targetDuration: config.duration,
        language: config.targetLanguage || 'id',
        platform: config.platform || 'youtube',
        genre: config.genre,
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
          platform: config.platform || 'youtube',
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
          platform: config.platform || 'youtube',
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
        return {
          creativeDirection: (cdData as Record<string, unknown>) || {},
          script: pronRecord?.normalizedScript || pronRecord || {},
          duration: config.duration,
          platform: config.platform || 'youtube',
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
          platform: config.platform || 'youtube',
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
        const timelinePath = path.join(outputDir, correlationId, 'timeline.json');
        // Set default resolution based on platform
        const defaultRes = isFacebook ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
        return {
          timelinePath,
          voicePath: (ttsRecord?.voicePath as string) || '',
          scriptPath: '',
          musicPath: '',
          resolution: defaultRes,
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
          platform: config.platform || 'youtube',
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
