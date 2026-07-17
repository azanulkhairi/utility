import { IAgent, AgentStatus } from '../contracts/IAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { createAgentEvent, CritiqueResult } from '../events/AgentEvents';

export abstract class BaseAgent implements IAgent {
  public abstract readonly id: string;
  public abstract readonly name: string;
  public abstract readonly version: string;
  public abstract readonly description: string;
  public abstract readonly capabilities: string[];

  protected context: IAgentContext | null = null;
  protected status: AgentStatus = 'idle';

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    this.context = context;
    this.status = 'ready';
    return Result.ok<void>();
  }

  public abstract execute(input: JSON, correlationId: string): Promise<Result<JSON>>;

  public async handleMessage(message: IAgentMessage): Promise<Result<JSON>> {
    this.context?.logger.debug(`Agent ${this.id} handling message: ${message.type}`, {
      correlationId: message.correlationId,
    });

    switch (message.type) {
      case 'task.assign':
        return this.execute(message.payload, message.correlationId);
      default:
        return this.onMessage(message);
    }
  }

  public getStatus(): AgentStatus {
    return this.status;
  }

  public async shutdown(): Promise<Result<void>> {
    this.status = 'shutdown';
    this.context = null;
    return Result.ok<void>();
  }

  protected setStatus(status: AgentStatus): void {
    this.status = status;
  }

  protected abstract onMessage(message: IAgentMessage): Promise<Result<JSON>>;

  protected async publishEvent(
    eventName: string,
    correlationId: string,
    metadata: Record<string, unknown>,
    _causationId?: string
  ): Promise<void> {
    if (!this.context?.eventBus) return;
    try {
      await this.context.eventBus.publish(createAgentEvent(
        eventName, this.id, correlationId, metadata
      ) as any);
    } catch {
      // Non-critical
    }
  }

  protected async selfCritique(output: JSON): Promise<CritiqueResult[]> {
    const results: CritiqueResult[] = [];
    const outputStr = typeof output === 'string' ? output : JSON.stringify(output);
    const outputObj = output as Record<string, unknown>;

    if (outputObj && typeof outputObj === 'object') {
      if (outputObj.wordCount !== undefined) {
        const wc = Number(outputObj.wordCount);
        results.push({
          checkName: 'word_count',
          passed: wc > 50 && wc < 5000,
          score: Math.min(1, Math.max(0, 1 - Math.abs(wc - 500) / 2000)),
          message: `Word count: ${wc} (target: 50-5000)`,
          suggestion: wc < 50 ? 'Output too short, consider expanding' : wc > 5000 ? 'Output too long, consider condensing' : undefined,
        });
      }

      if (outputObj.sections && Array.isArray(outputObj.sections)) {
        const sections = outputObj.sections as Array<Record<string, unknown>>;
        const uniquePurposes = new Set(sections.map(s => s.purpose).filter(Boolean));
        results.push({
          checkName: 'section_variety',
          passed: uniquePurposes.size >= 2,
          score: Math.min(1, uniquePurposes.size / 5),
          message: `Section purpose variety: ${uniquePurposes.size} unique types`,
          suggestion: uniquePurposes.size < 2 ? 'Add more variety in section types' : undefined,
        });
      }

      if (outputObj.metadata && typeof outputObj.metadata === 'object') {
        const meta = outputObj.metadata as Record<string, unknown>;
        const hasEmotion = meta.dominantEmotion || meta.emotion;
        results.push({
          checkName: 'emotion_metadata',
          passed: !!hasEmotion,
          score: hasEmotion ? 1 : 0,
          message: hasEmotion ? `Has emotion: ${hasEmotion}` : 'Missing emotion metadata',
          suggestion: !hasEmotion ? 'Add emotional metadata for downstream agents' : undefined,
        });
      }

      if (outputObj.scenes && Array.isArray(outputObj.scenes)) {
        const scenes = outputObj.scenes as Array<Record<string, unknown>>;
        const shotCount = scenes.reduce((sum, s) => sum + ((s.shots as Array<unknown>)?.length || 0), 0);
        results.push({
          checkName: 'shot_diversity',
          passed: shotCount >= 3,
          score: Math.min(1, shotCount / 20),
          message: `Total shots: ${shotCount}`,
          suggestion: shotCount < 3 ? 'Need more shots for visual variety' : undefined,
        });
      }
    }

    const repetitionCheck = this.detectRepetition(outputStr);
    if (repetitionCheck.found) {
      results.push({
        checkName: 'repetition',
        passed: false,
        score: 0.4,
        message: `Repetitive patterns: ${repetitionCheck.patterns.slice(0, 3).join('; ')}`,
        suggestion: 'Vary sentence structure and vocabulary',
      });
    }

    if (results.length === 0) {
      results.push({
        checkName: 'basic_structure',
        passed: true,
        score: 0.8,
        message: 'Output is valid and structured',
      });
    }

    return results;
  }

  protected detectRepetition(text: string): { found: boolean; patterns: string[] } {
    const patterns: string[] = [];
    const sentences = text.split(/[.!?]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
    const seen = new Map<string, number>();
    for (const sentence of sentences) {
      const key = sentence.split(/\s+/).slice(0, 4).join(' ');
      seen.set(key, (seen.get(key) || 0) + 1);
    }
    for (const [start, count] of seen) {
      if (count > 2 && start.length > 10) {
        patterns.push(`"${start.slice(0, 30)}..." x${count}`);
      }
    }
    return { found: patterns.length > 0, patterns };
  }
}
