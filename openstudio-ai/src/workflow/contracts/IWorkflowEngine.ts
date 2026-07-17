import { Result, ID, JSON } from '../../core/types';
import { IWorkflow } from './IWorkflow';
import { IWorkflowExecution } from './IWorkflow';

export interface IWorkflowEngine {
  registerWorkflow(workflow: IWorkflow): Promise<Result<void>>;
  unregisterWorkflow(workflowId: ID): Promise<Result<void>>;
  getWorkflow(workflowId: ID): Promise<Result<IWorkflow>>;
  startExecution(workflowId: ID, projectId: ID, input?: JSON): Promise<Result<ID>>;
  pauseExecution(executionId: ID): Promise<Result<void>>;
  resumeExecution(executionId: ID): Promise<Result<void>>;
  cancelExecution(executionId: ID): Promise<Result<void>>;
  getExecution(executionId: ID): Promise<Result<IWorkflowExecution>>;
  getExecutionStatus(executionId: ID): Promise<Result<IWorkflowExecution['status']>>;
  listWorkflows(): Promise<Result<IWorkflow[]>>;
  listExecutions(workflowId?: ID): Promise<Result<IWorkflowExecution[]>>;
}
