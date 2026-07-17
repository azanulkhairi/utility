import { IPluginManifest } from './IPluginManifest';
import { IPluginContext } from './IPluginContext';
import { Result, JSON } from '../../core/types';

export interface IPlugin {
  readonly manifest: IPluginManifest;

  initialize(context: IPluginContext): Promise<Result<void>>;
  activate(): Promise<Result<void>>;
  deactivate(): Promise<Result<void>>;
  shutdown(): Promise<Result<void>>;

  onHook(hookName: string, payload: JSON): Promise<Result<JSON>>;
  getStatus(): PluginStatus;
  getConfig(): JSON;
  updateConfig(config: JSON): Promise<Result<void>>;
}

export type PluginStatus = 'registered' | 'initializing' | 'active' | 'inactive' | 'error' | 'shutdown';
