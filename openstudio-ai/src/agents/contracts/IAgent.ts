import { Result, JSON } from '../../core/types';
import { IAgentContext } from './IAgentContext';
import { IAgentMessage } from './IAgentMessage';

export interface IAgent {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly capabilities: string[];

  initialize(context: IAgentContext): Promise<Result<void>>;
  execute(input: JSON, correlationId: string): Promise<Result<JSON>>;
  handleMessage(message: IAgentMessage): Promise<Result<JSON>>;
  getStatus(): AgentStatus;
  shutdown(): Promise<Result<void>>;
}

export type AgentStatus = 'idle' | 'initializing' | 'ready' | 'busy' | 'error' | 'shutdown';
