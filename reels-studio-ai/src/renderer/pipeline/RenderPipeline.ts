import { IRenderPipeline } from '../contracts/IRenderPipeline';
import { IRenderStage } from '../contracts/IRenderStage';
import { IRenderContext } from '../contracts/IRenderContext';
import { Result } from '../../core/types';

export class RenderPipeline implements IRenderPipeline {
  public readonly stages: IRenderStage[] = [];

  constructor(
    public readonly id: string,
    public readonly name: string
  ) {}

  public addStage(stage: IRenderStage): void {
    this.stages.push(stage);
    this.reorderStages();
  }

  public removeStage(stageId: string): void {
    const index = this.stages.findIndex((s) => s.id === stageId);
    if (index !== -1) {
      this.stages.splice(index, 1);
      this.reorderStages();
    }
  }

  public insertStageAfter(targetStageId: string, stage: IRenderStage): void {
    const index = this.stages.findIndex((s) => s.id === targetStageId);
    if (index !== -1) {
      this.stages.splice(index + 1, 0, stage);
      this.reorderStages();
    }
  }

  public insertStageBefore(targetStageId: string, stage: IRenderStage): void {
    const index = this.stages.findIndex((s) => s.id === targetStageId);
    if (index !== -1) {
      this.stages.splice(index, 0, stage);
      this.reorderStages();
    }
  }

  public async execute(context: IRenderContext): Promise<Result<IRenderContext>> {
    for (const stage of this.stages) {
      context.currentStage = stage.id;

      const isValid = await stage.validate();
      if (!isValid) {
        return Result.fail(new Error(`Stage ${stage.id} (${stage.name}) validation failed`));
      }

      const result = await stage.process(context);

      if (result.isFailure) {
        return Result.fail(new Error(`Stage ${stage.id} (${stage.name}) failed: ${result.error}`));
      }

      context.progress = this.calculateProgress(stage);
    }

    return Result.ok(context);
  }

  public getStageOrder(): string[] {
    return this.stages.map((s) => s.id);
  }

  public async validate(): Promise<boolean> {
    for (const stage of this.stages) {
      const valid = await stage.validate();
      if (!valid) return false;
    }
    return true;
  }

  private reorderStages(): void {
    this.stages.sort((a, b) => a.order - b.order);
  }

  private calculateProgress(currentStage: IRenderStage): number {
    const stageIndex = this.stages.indexOf(currentStage);
    if (stageIndex === -1) return 0;

    const baseProgress = (stageIndex / this.stages.length) * 100;
    const stageContribution = (1 / this.stages.length) * currentStage.getProgress();

    return Math.round(baseProgress + stageContribution);
  }
}
