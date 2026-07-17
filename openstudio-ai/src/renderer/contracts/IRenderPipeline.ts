import { IRenderStage } from './IRenderStage';
import { IRenderContext } from './IRenderContext';
import { Result } from '../../core/types';

export interface IRenderPipeline {
  readonly id: string;
  readonly name: string;
  readonly stages: IRenderStage[];

  addStage(stage: IRenderStage): void;
  removeStage(stageId: string): void;
  insertStageAfter(targetStageId: string, stage: IRenderStage): void;
  insertStageBefore(targetStageId: string, stage: IRenderStage): void;
  execute(context: IRenderContext): Promise<Result<IRenderContext>>;
  getStageOrder(): string[];
  validate(): Promise<boolean>;
}
