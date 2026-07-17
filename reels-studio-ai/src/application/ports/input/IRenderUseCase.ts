import { Result } from '../../../core/types';
import { ID } from '../../../core/types';

export interface IRenderProgress {
  readonly renderId: ID;
  readonly projectId: ID;
  readonly progress: number;
  readonly stage: string;
  readonly status: 'pending' | 'rendering' | 'completed' | 'failed' | 'cancelled';
  readonly error?: string;
  readonly outputPath?: string;
  readonly startedAt: number;
  readonly completedAt?: number;
}

export interface IStartRenderInput {
  projectId: ID;
  scriptId: ID;
  outputFormat: string;
  resolution: string;
  frameRate: number;
  quality: string;
}

export interface IRenderUseCase {
  startRender(input: IStartRenderInput): Promise<Result<ID>>;
  getRenderStatus(renderId: ID): Promise<Result<IRenderProgress>>;
  cancelRender(renderId: ID): Promise<Result<boolean>>;
  listRendersByProject(projectId: ID): Promise<Result<IRenderProgress[]>>;
  getRenderOutput(renderId: ID): Promise<Result<string>>;
}
