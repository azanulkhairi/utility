import { ID, JSON, Timestamp } from '../../core/types';

export type AgentMessageType =
  | 'task.assign'
  | 'task.progress'
  | 'task.completed'
  | 'task.failed'
  | 'task.cancelled'
  | 'agent.ready'
  | 'agent.busy'
  | 'agent.error'
  | 'query'
  | 'response'
  | 'event';

export interface IAgentMessage {
  readonly id: ID;
  readonly type: AgentMessageType;
  readonly source: string;
  readonly target?: string;
  readonly correlationId: string;
  readonly causationId?: string;
  readonly payload: JSON;
  readonly timestamp: Timestamp;
  readonly priority: number;
  readonly ttl: number;
}
