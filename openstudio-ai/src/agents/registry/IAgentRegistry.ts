import { IAgent } from '../contracts/IAgent';
import { Result } from '../../core/types';

export interface IAgentRegistry {
  register(agent: IAgent): Promise<Result<void>>;
  unregister(agentId: string): Promise<Result<void>>;
  get(agentId: string): Promise<Result<IAgent>>;
  getAll(): Promise<Result<IAgent[]>>;
  findByCapability(capability: string): Promise<Result<IAgent[]>>;
  isRegistered(agentId: string): Promise<boolean>;
  getRegisteredCount(): Promise<number>;
}
