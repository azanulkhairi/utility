import { ID, JSON, Timestamp } from '../../core/types';
import { IWorkflowNode } from './IWorkflowNode';

export type WorkflowStatus = 'pending' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';

export interface IWorkflow {
  readonly id: ID;
  readonly name: string;
  readonly description: string;
  readonly version: string;
  readonly nodes: IWorkflowNode[];
  readonly edges: IWorkflowEdge[];
  readonly status: WorkflowStatus;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
  readonly metadata: JSON;
}

export interface IWorkflowEdge {
  readonly sourceNodeId: ID;
  readonly targetNodeId: ID;
  readonly condition?: string;
  readonly dataMapping?: Record<string, string>;
}

export interface IWorkflowExecution {
  id: ID;
  workflowId: ID;
  projectId: ID;
  status: WorkflowStatus;
  currentNodeId?: ID;
  progress: number;
  error?: string;
  startedAt: Timestamp;
  completedAt?: Timestamp;
  nodeResults: Map<ID, JSON>;
  metadata: JSON;
}
