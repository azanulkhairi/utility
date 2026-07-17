import { IWorkflowNode, WorkflowNodeType, WorkflowNodeStatus, WorkflowNodeResult } from '../contracts/IWorkflowNode';
import { IWorkflowContext } from '../contracts/IWorkflowContext';
import { ID, JSON } from '../../core/types';

export interface WorkflowNodeConfig {
  agentId?: string;
  taskType?: string;
  condition?: string;
  subworkflowId?: ID;
  eventName?: string;
  transformFn?: string;
  [key: string]: unknown;
}

export abstract class WorkflowNode implements IWorkflowNode {
  public abstract readonly id: ID;
  public abstract readonly name: string;
  public abstract readonly type: WorkflowNodeType;
  public abstract readonly config: JSON;

  public timeout: number = 300000;
  public retryCount: number = 0;
  public retryDelay: number = 1000;
  public status: WorkflowNodeStatus = 'pending';

  public abstract execute(context: IWorkflowContext): Promise<WorkflowNodeResult>;

  public async validate(): Promise<boolean> {
    return true;
  }

  public getOutput(): JSON {
    return {};
  }

  protected createResult(success: boolean, output: JSON, error?: string, duration?: number): WorkflowNodeResult {
    return {
      success,
      output,
      error,
      duration: duration ?? 0,
    };
  }
}
