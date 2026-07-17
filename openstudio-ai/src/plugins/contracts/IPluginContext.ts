import { ILogger } from '../../core/logger';
import { IEventBus } from '../../core/event-bus';
import { IContainer } from '../../core/container';
import { IStorageProvider } from '../../infrastructure/storage/IStorageProvider';
import { ICacheProvider } from '../../infrastructure/cache/ICacheProvider';
import { IConfigLoader } from '../../infrastructure/config/IConfigLoader';
import { IAgentRegistry } from '../../agents/registry/IAgentRegistry';
import { JSON } from '../../core/types';

export interface IPluginContext {
  readonly pluginId: string;
  readonly logger: ILogger;
  readonly eventBus: IEventBus;
  readonly container: IContainer;
  readonly storage: IStorageProvider;
  readonly cache: ICacheProvider;
  readonly config: IConfigLoader;
  readonly agentRegistry: IAgentRegistry;
  readonly dataPath: string;
  readonly metadata: JSON;
}
