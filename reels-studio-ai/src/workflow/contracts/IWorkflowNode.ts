import { ID, JSON } from '../../core/types';
import { IWorkflowContext } from './IWorkflowContext';

export type WorkflowNodeType = 'task' | 'condition' | 'parallel' | 'subworkflow' | 'event' | 'transform';

export type WorkflowNodeStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';

export interface IWorkflowNode {
  readonly id: ID;
  readonly name: string;
  readonly type: WorkflowNodeType;
  readonly config: JSON;
  readonly timeout: number;
  readonly retryCount: number;
  readonly retryDelay: number;
  readonly status: WorkflowNodeStatus;

  execute(context: IWorkflowContext): Promise<WorkflowNodeResult>;
  validate(): Promise<boolean>;
  getOutput(): JSON;
}

export interface WorkflowNodeResult {
  success: boolean;
  output: JSON;
  error?: string;
  duration: number;
}
