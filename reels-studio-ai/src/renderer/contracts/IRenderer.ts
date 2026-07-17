import { Result, ID, JSON, Timestamp } from '../../core/types';

export type RendererStatus = 'idle' | 'initializing' | 'ready' | 'rendering' | 'error' | 'shutdown';

export type RenderQuality = 'draft' | 'low' | 'medium' | 'high' | 'premium';

export type RenderFormat = 'mp4' | 'mov' | 'avi' | 'webm';

export interface IRenderOutput {
  readonly renderId: ID;
  readonly projectId: ID;
  readonly filePath: string;
  readonly format: RenderFormat;
  readonly resolution: string;
  readonly duration: number;
  readonly fileSize: number;
  readonly quality: RenderQuality;
  readonly checksum: string;
  readonly completedAt: Timestamp;
}

export interface IRenderer {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly supportedFormats: RenderFormat[];
  readonly supportedQualities: RenderQuality[];

  initialize(config: JSON): Promise<Result<void>>;
  render(projectId: ID, config: IRenderConfig): Promise<Result<ID>>;
  getStatus(): RendererStatus;
  getProgress(renderId: ID): Promise<Result<number>>;
  cancelRender(renderId: ID): Promise<Result<boolean>>;
  getOutput(renderId: ID): Promise<Result<IRenderOutput>>;
  shutdown(): Promise<Result<void>>;
}

export interface IRenderConfig {
  scriptId: ID;
  scenes: ID[];
  format: RenderFormat;
  resolution: string;
  frameRate: number;
  quality: RenderQuality;
  outputPath: string;
  metadata?: JSON;
}
