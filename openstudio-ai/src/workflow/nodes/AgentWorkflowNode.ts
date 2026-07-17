import { WorkflowNode } from './WorkflowNode';
import { WorkflowNodeType, WorkflowNodeResult } from '../contracts/IWorkflowNode';
import { IWorkflowContext } from '../contracts/IWorkflowContext';
import { IAgent } from '../../agents/contracts/IAgent';
import { IAgentContext } from '../../agents/contracts/IAgentContext';
import { JSON } from '../../core/types';
import { CritiqueResult } from '../../agents/events/AgentEvents';

export interface AgentWorkflowNodeConfig {
  agent: IAgent;
  inputMapper?: (context: IWorkflowContext) => Promise<Record<string, unknown>>;
  outputHandler?: (result: JSON, context: IWorkflowContext) => Promise<void>;
}

export class AgentWorkflowNode extends WorkflowNode {
  public readonly id: string;
  public readonly name: string;
  public readonly type: WorkflowNodeType = 'task';
  public readonly config: JSON;

  private readonly agent: IAgent;
  private readonly inputMapper?: (context: IWorkflowContext) => Promise<Record<string, unknown>>;
  private readonly outputHandler?: (result: JSON, context: IWorkflowContext) => Promise<void>;

  constructor(config: AgentWorkflowNodeConfig) {
    super();
    this.agent = config.agent;
    this.id = `agent_${config.agent.id}`;
    this.name = config.agent.name;
    this.config = { agentId: config.agent.id, agentVersion: config.agent.version } as unknown as JSON;
    this.inputMapper = config.inputMapper;
    this.outputHandler = config.outputHandler;
    this.timeout = 600000;
    this.retryCount = 1;
    this.retryDelay = 2000;
  }

  public async execute(context: IWorkflowContext): Promise<WorkflowNodeResult> {
    const startTime = Date.now();
    const correlationId = context.executionId;

    try {
      const agentContext = await this.buildAgentContext(context, correlationId);
      await this.agent.initialize(agentContext);

      const input = this.inputMapper
        ? (await this.inputMapper(context)) as unknown as JSON
        : {} as JSON;

      const result = await this.agent.execute(input, correlationId);

      if (result.isFailure) {
        return this.createResult(false, {}, result.error?.toString(), Date.now() - startTime);
      }

      if (this.outputHandler) {
        await this.outputHandler(result.value, context);
      } else {
        await context.setData(`${this.agent.id}_output`, result.value);
      }

      const critiqueResults = await this.performSelfCritique(result.value);
      await context.setData(`${this.agent.id}_critique`, critiqueResults as unknown as JSON);

      return this.createResult(true, result.value, undefined, Date.now() - startTime);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      return this.createResult(false, {}, errorMsg, Date.now() - startTime);
    }
  }

  private async performSelfCritique(output: JSON): Promise<CritiqueResult[]> {
    const results: CritiqueResult[] = [];
    const outputObj = output as Record<string, unknown>;

    if (outputObj && typeof outputObj === 'object') {
      if (outputObj.wordCount !== undefined) {
        const wc = Number(outputObj.wordCount);
        results.push({
          checkName: 'word_count',
          passed: wc > 50 && wc < 5000,
          score: Math.min(1, Math.max(0, 1 - Math.abs(wc - 500) / 2000)),
          message: `Word count: ${wc}`,
          suggestion: wc < 50 ? 'Output too short, consider expanding' : undefined,
        });
      }

      if (outputObj.sections && Array.isArray(outputObj.sections)) {
        const sections = outputObj.sections as Array<Record<string, unknown>>;
        const uniquePurposes = new Set(sections.map(s => s.purpose).filter(Boolean));
        results.push({
          checkName: 'section_variety',
          passed: uniquePurposes.size >= 2,
          score: Math.min(1, uniquePurposes.size / 5),
          message: `Section types: ${uniquePurposes.size}`,
          suggestion: uniquePurposes.size < 2 ? 'Add more variety in section types' : undefined,
        });
      }

      if (outputObj.metadata && typeof outputObj.metadata === 'object') {
        const meta = outputObj.metadata as Record<string, unknown>;
        results.push({
          checkName: 'emotion_metadata',
          passed: !!(meta.dominantEmotion || meta.emotion),
          score: meta.dominantEmotion ? 1 : 0.5,
          message: meta.dominantEmotion ? `Emotion: ${meta.dominantEmotion}` : 'Missing emotion metadata',
          suggestion: !meta.dominantEmotion ? 'Add emotional metadata for downstream agents' : undefined,
        });
      }
    }

    if (results.length === 0) {
      results.push({ checkName: 'basic_structure', passed: true, score: 0.8, message: 'Output is valid' });
    }

    return results;
  }

  private async buildAgentContext(context: IWorkflowContext, correlationId: string): Promise<IAgentContext> {
    const outputDir = String((context.config as Record<string, unknown>)['outputDir'] || 'output');
    return {
      agentId: this.agent.id,
      correlationId,
      eventBus: context.eventBus,
      logger: context.logger,
      config: { outputDir } as unknown as JSON,
      metadata: {},
      sendMessage: async () => {},
      getState: async (key: string) => context.getData(`${this.agent.id}_${key}`),
      setState: async (key: string, value: JSON) => context.setData(`${this.agent.id}_${key}`, value),
    };
  }
}
