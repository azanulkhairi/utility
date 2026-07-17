import { IRenderContext } from './IRenderContext';
import { Result, JSON } from '../../core/types';

export type RenderStageType =
  | 'preprocessing'
  | 'composition'
  | 'audio'
  | 'subtitles'
  | 'effects'
  | 'encoding'
  | 'postprocessing';

export interface IRenderStage {
  readonly id: string;
  readonly name: string;
  readonly type: RenderStageType;
  readonly order: number;
  readonly config: JSON;

  initialize(config: JSON): Promise<Result<void>>;
  process(context: IRenderContext): Promise<Result<IRenderContext>>;
  cleanup(): Promise<Result<void>>;
  getProgress(): number;
  validate(): Promise<boolean>;
}
