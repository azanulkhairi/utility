import { JSON, ID } from '../../core/types';
import { ILogger } from '../../core/logger';
import { IEventBus } from '../../core/event-bus';

export interface IWorkflowContext {
  readonly workflowId: ID;
  readonly executionId: ID;
  readonly projectId: ID;
  readonly logger: ILogger;
  readonly eventBus: IEventBus;
  readonly config: JSON;

  getData(key: string): Promise<JSON | null>;
  setData(key: string, value: JSON): Promise<void>;
  getGlobal(key: string): Promise<JSON | null>;
  setGlobal(key: string, value: JSON): Promise<void>;
  abort(reason: string): Promise<void>;
}
