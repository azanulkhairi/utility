import { JSON, ID, Timestamp } from '../../core/types';

export interface IRenderContext {
  readonly renderId: ID;
  readonly projectId: ID;
  readonly pipelineId: string;
  readonly startedAt: Timestamp;
  readonly config: JSON;

  currentStage: string;
  progress: number;
  output: Record<string, unknown>;
  temporaryFiles: string[];
  errors: string[];
  metadata: JSON;

  setOutput(key: string, value: unknown): void;
  getOutput<T>(key: string): T | undefined;
  addTempFile(filePath: string): void;
  addError(error: string): void;
}
