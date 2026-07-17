import { JSON, ID } from '../../core/types';
import { IEventBus } from '../../core/event-bus';
import { ILogger } from '../../core/logger';
import { IAgentMessage } from './IAgentMessage';

export interface IAgentContext {
  readonly agentId: string;
  readonly projectId?: ID;
  readonly correlationId: string;
  readonly eventBus: IEventBus;
  readonly logger: ILogger;
  readonly config: JSON;
  readonly metadata: JSON;

  sendMessage(message: IAgentMessage): Promise<void>;
  getState(key: string): Promise<JSON | null>;
  setState(key: string, value: JSON): Promise<void>;
}
