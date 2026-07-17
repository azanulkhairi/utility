import { Result } from '../../../core/types';
import { ID, JSON } from '../../../core/types';

export interface IAgentTask {
  readonly id: ID;
  readonly agentId: string;
  readonly projectId: ID;
  readonly input: JSON;
  readonly status: 'pending' | 'running' | 'completed' | 'failed';
  readonly output?: JSON;
  readonly error?: string;
  readonly startedAt?: number;
  readonly completedAt?: number;
}

export interface IAgentUseCase {
  executeTask(agentId: string, projectId: ID, input: JSON): Promise<Result<ID>>;
  getTaskStatus(taskId: ID): Promise<Result<IAgentTask>>;
  listTasksByProject(projectId: ID): Promise<Result<IAgentTask[]>>;
  cancelTask(taskId: ID): Promise<Result<boolean>>;
}
