import './loadEnv';
import { Container, IContainer } from './core/container';
import { EventBus, IEventBus } from './core/event-bus';
import { ConsoleLogger, ILogger, LogLevel } from './core/logger';
import { ConfigLoader, IConfigLoader } from './infrastructure/config';
import { FileCacheProvider, ICacheProvider } from './infrastructure/cache';
import { LocalStorageProvider, IStorageProvider } from './infrastructure/storage';
import { AgentRegistry, IAgentRegistry } from './agents/registry';
import { PluginRegistry, IPluginRegistry } from './plugins/registry';
import { WorkflowEngine, IWorkflowEngine } from './workflow';
import { IOrchestrator, OrchestratorHealth } from './application/services/IOrchestrator';
import { Result } from './core/types';

export class ReelsStudioAI implements IOrchestrator {
  private readonly startTime: number = Date.now();
  private initialized = false;

  public readonly container: IContainer;
  public readonly logger: ILogger;
  public readonly eventBus: IEventBus;
  public readonly configLoader: IConfigLoader;
  public readonly cacheProvider: ICacheProvider;
  public readonly storageProvider: IStorageProvider;
  public readonly agentRegistry: IAgentRegistry;
  public readonly pluginRegistry: IPluginRegistry;
  public readonly workflowEngine: IWorkflowEngine;

  constructor() {
    this.container = new Container();

    this.logger = new ConsoleLogger(LogLevel.INFO);

    this.eventBus = new EventBus();
    this.configLoader = new ConfigLoader();
    this.cacheProvider = new FileCacheProvider();
    this.storageProvider = new LocalStorageProvider();
    this.agentRegistry = new AgentRegistry();
    this.pluginRegistry = new PluginRegistry();
    this.workflowEngine = new WorkflowEngine(this.eventBus, this.logger);
  }

  public async initialize(): Promise<Result<void>> {
    if (this.initialized) {
      return Result.ok<void>();
    }

    try {
      this.logger.info('Initializing Reels Studio AI...');

      await this.configLoader.load();
      this.logger.info('Configuration loaded');

      this.registerCoreDependencies();

      this.initialized = true;
      this.logger.info('Reels Studio AI initialized successfully');

      return Result.ok<void>();
    } catch (error) {
      this.logger.error('Failed to initialize Reels Studio AI', { error: String(error) });
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public async shutdown(): Promise<Result<void>> {
    this.logger.info('Shutting down Reels Studio AI...');

    try {
      await this.workflowEngine.listExecutions();
      this.logger.info('Reels Studio AI shutdown complete');

      return Result.ok<void>();
    } catch (error) {
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public async getHealth(): Promise<Result<OrchestratorHealth>> {
    const components: OrchestratorHealth['components'] = {
      core: this.initialized ? 'healthy' : 'not_initialized',
      config: 'healthy',
      eventBus: 'healthy',
      cache: 'healthy',
      storage: 'healthy',
      agentRegistry: 'healthy',
      pluginRegistry: 'healthy',
      workflowEngine: 'healthy',
    };

    const hasUnhealthy = Object.values(components).some((s) => s === 'unhealthy');
    const hasNotInitialized = Object.values(components).some((s) => s === 'not_initialized');

    const status = hasUnhealthy ? 'unhealthy' : hasNotInitialized ? 'degraded' : 'healthy';

    return Result.ok({
      status,
      version: '1.0.0',
      uptime: Date.now() - this.startTime,
      components,
    });
  }

  private registerCoreDependencies(): void {
    this.container.register('ILogger', ConsoleLogger, 'singleton');
    this.container.register('IEventBus', EventBus, 'singleton');
    this.container.register('IConfigLoader', ConfigLoader, 'singleton');
    this.container.register('ICacheProvider', FileCacheProvider, 'singleton');
    this.container.register('IStorageProvider', LocalStorageProvider, 'singleton');
    this.container.register('IAgentRegistry', AgentRegistry, 'singleton');
    this.container.register('IPluginRegistry', PluginRegistry, 'singleton');
    this.container.register('IWorkflowEngine', WorkflowEngine, 'singleton');
  }
}

export * from './core/container';
export * from './core/event-bus';
export * from './core/logger';
export * from './core/types';

export * from './domain/entities/IProject';
export * from './domain/entities/IScript';
export * from './domain/entities/IScene';
export * from './domain/entities/IAsset';
export * from './domain/events/ProjectEvents';
export * from './domain/events/ScriptEvents';
export * from './domain/events/RenderEvents';
export * from './domain/repository/IRepository';

export * from './application/ports/input/IProjectUseCase';
export * from './application/ports/input/IScriptUseCase';
export * from './application/ports/input/IRenderUseCase';
export * from './application/ports/input/IWorkflowUseCase';
export * from './application/ports/output/IProjectRepository';
export * from './application/ports/output/IScriptRepository';
export * from './application/ports/output/ISceneRepository';
export * from './application/ports/output/IAssetRepository';
export * from './application/ports/output/IStorageService';
export * from './application/ports/output/ICacheService';
export * from './application/services/IOrchestrator';

export * from './infrastructure/config';
export * from './infrastructure/cache';
export * from './infrastructure/storage';
export * from './infrastructure/persistence';

export * from './agents/contracts';
export * from './agents/base/BaseAgent';
export * from './agents/registry';

export * from './workflow';

export * from './renderer';

export * from './plugins/contracts/IPlugin';
export * from './plugins/contracts/IPluginManifest';
export * from './plugins/contracts/IPluginContext';
export * from './plugins/registry';
