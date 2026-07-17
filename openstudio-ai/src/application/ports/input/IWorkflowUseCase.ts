import { Result } from '../../../core/types';
import { ID } from '../../../core/types';

export interface IWorkflowDefinition {
  readonly id: ID;
  readonly name: string;
  readonly description: string;
  readonly nodes: IWorkflowNodeDefinition[];
  readonly edges: IWorkflowEdgeDefinition[];
}

export interface IWorkflowNodeDefinition {
  readonly id: ID;
  readonly type: string;
  readonly name: string;
  readonly config: Record<string, unknown>;
}

export interface IWorkflowEdgeDefinition {
  readonly sourceId: ID;
  readonly targetId: ID;
  readonly condition?: string;
}

export interface IWorkflowUseCase {
  createWorkflow(definition: Omit<IWorkflowDefinition, 'id'>): Promise<Result<IWorkflowDefinition>>;
  getWorkflow(id: ID): Promise<Result<IWorkflowDefinition>>;
  listWorkflows(): Promise<Result<IWorkflowDefinition[]>>;
  executeWorkflow(workflowId: ID, projectId: ID): Promise<Result<ID>>;
  getExecutionStatus(executionId: ID): Promise<Result<import('../../../workflow/contracts/IWorkflow').IWorkflowExecution>>;
  cancelExecution(executionId: ID): Promise<Result<boolean>>;
}
