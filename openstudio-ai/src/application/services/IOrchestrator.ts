import { Result } from '../../core/types';

export interface IOrchestrator {
  initialize(): Promise<Result<void>>;
  shutdown(): Promise<Result<void>>;
  getHealth(): Promise<Result<OrchestratorHealth>>;
}

export interface OrchestratorHealth {
  status: 'healthy' | 'degraded' | 'unhealthy';
  version: string;
  uptime: number;
  components: Record<string, 'healthy' | 'unhealthy' | 'not_initialized'>;
}
