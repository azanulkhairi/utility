import { IPlugin, PluginStatus } from '../contracts/IPlugin';
import { Result } from '../../core/types';

export interface IPluginRegistry {
  register(plugin: IPlugin): Promise<Result<void>>;
  unregister(pluginId: string): Promise<Result<void>>;
  get(pluginId: string): Promise<Result<IPlugin>>;
  getAll(): Promise<Result<IPlugin[]>>;
  findByHook(hookName: string): Promise<Result<IPlugin[]>>;
  activatePlugin(pluginId: string): Promise<Result<void>>;
  deactivatePlugin(pluginId: string): Promise<Result<void>>;
  getPluginStatus(pluginId: string): Promise<Result<PluginStatus>>;
  isRegistered(pluginId: string): Promise<boolean>;
  getRegisteredCount(): Promise<number>;
  loadFromDirectory(directory: string): Promise<Result<IPlugin[]>>;
}
