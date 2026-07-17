import { IAgentRegistry } from './IAgentRegistry';
import { IAgent } from '../contracts/IAgent';
import { Result } from '../../core/types';

export class AgentRegistry implements IAgentRegistry {
  private readonly agents = new Map<string, IAgent>();

  public async register(agent: IAgent): Promise<Result<void>> {
    if (this.agents.has(agent.id)) {
      return Result.fail(new Error(`Agent ${agent.id} is already registered`));
    }

    this.agents.set(agent.id, agent);
    return Result.ok<void>();
  }

  public async unregister(agentId: string): Promise<Result<void>> {
    if (!this.agents.has(agentId)) {
      return Result.fail(new Error(`Agent ${agentId} is not registered`));
    }

    this.agents.delete(agentId);
    return Result.ok<void>();
  }

  public async get(agentId: string): Promise<Result<IAgent>> {
    const agent = this.agents.get(agentId);

    if (!agent) {
      return Result.fail(new Error(`Agent ${agentId} not found`));
    }

    return Result.ok(agent);
  }

  public async getAll(): Promise<Result<IAgent[]>> {
    return Result.ok(Array.from(this.agents.values()));
  }

  public async findByCapability(capability: string): Promise<Result<IAgent[]>> {
    const agents = Array.from(this.agents.values()).filter((agent) =>
      agent.capabilities.includes(capability)
    );

    return Result.ok(agents);
  }

  public async isRegistered(agentId: string): Promise<boolean> {
    return this.agents.has(agentId);
  }

  public async getRegisteredCount(): Promise<number> {
    return this.agents.size;
  }
}
