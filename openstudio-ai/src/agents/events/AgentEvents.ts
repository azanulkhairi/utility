import { JSON } from '../../core/types';

export type AgentEventType =
  | 'agent.execution.started'
  | 'agent.execution.progress'
  | 'agent.execution.completed'
  | 'agent.execution.failed'
  | 'agent.self.critique';

export interface CritiqueResult {
  checkName: string;
  passed: boolean;
  score: number;
  message: string;
  suggestion?: string;
}

export function createAgentEvent(
  eventName: string,
  aggregateId: string,
  correlationId: string,
  metadata: Record<string, unknown>,
  causationId?: string
): JSON {
  return {
    eventName,
    aggregateId,
    aggregateType: 'agent',
    version: 1,
    timestamp: Date.now(),
    correlationId,
    causationId,
    metadata,
  } as unknown as JSON;
}

export const AGENT_EVENTS = {
  EXECUTION_STARTED: 'agent.execution.started' as const,
  EXECUTION_PROGRESS: 'agent.execution.progress' as const,
  EXECUTION_COMPLETED: 'agent.execution.completed' as const,
  EXECUTION_FAILED: 'agent.execution.failed' as const,
  SELF_CRITIQUE: 'agent.self.critique' as const,
};
