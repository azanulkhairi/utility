# OpenStudio AI — Agent Protocol

## Overview

Agents are autonomous workers that perform specialized tasks. They communicate exclusively via the EventBus using JSON messages.

## Agent Lifecycle

```
┌─────────┐     ┌────────────┐     ┌───────┐     ┌──────────┐     ┌──────────┐
│  IDLE   │────▶│INITIALIZING│────▶│ READY │────▶│  BUSY    │────▶│ SHUTDOWN │
└─────────┘     └────────────┘     └───────┘     └──────────┘     └──────────┘
                                        │               │
                                        │               ▼
                                        │          ┌────────┐
                                        └──────────│ ERROR  │
                                                   └────────┘
```

### States

| State | Description |
|-------|-------------|
| `idle` | Agent created but not initialized |
| `initializing` | Agent is setting up resources |
| `ready` | Agent is ready to accept tasks |
| `busy` | Agent is processing a task |
| `error` | Agent encountered an error |
| `shutdown` | Agent has been shut down |

## Agent Contract

Every agent must implement the `IAgent` interface:

```typescript
interface IAgent {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly capabilities: string[];

  initialize(context: IAgentContext): Promise<Result<void>>;
  execute(input: JSON, correlationId: string): Promise<Result<JSON>>;
  handleMessage(message: IAgentMessage): Promise<Result<JSON>>;
  getStatus(): AgentStatus;
  shutdown(): Promise<Result<void>>;
}
```

## Message Flow

```
Orchestrator                  Agent A                 Agent B
    │                           │                       │
    │── task.assign ──────────► │                       │
    │                           │── task.progress ────► │
    │                           │── task.completed ───► │
    │◄── task.completed ─────── │                       │
    │                           │                       │
```

### Task Assignment

1. Orchestrator publishes a `task.assign` message
2. Target agent receives the message via subscription
3. Agent sets status to `busy` and begins processing
4. Agent sends periodic `task.progress` updates
5. Agent sends `task.completed` or `task.failed` when done
6. Agent returns to `ready` state

## Context

Each agent receives an `IAgentContext` on initialization:

```typescript
interface IAgentContext {
  agentId: string;
  projectId?: string;
  correlationId: string;
  eventBus: IEventBus;
  logger: ILogger;
  config: JSON;
  metadata: JSON;
  sendMessage(message: IAgentMessage): Promise<void>;
  getState(key: string): Promise<JSON | null>;
  setState(key: string, value: JSON): Promise<void>;
}
```

## Creating an Agent

```typescript
import { BaseAgent, IAgentContext } from '@agents/index';
import { Result, JSON } from '@core/types';

export class MyAgent extends BaseAgent {
  readonly id = 'my-agent';
  readonly name = 'My Custom Agent';
  readonly version = '1.0.0';
  readonly description = 'Does something useful';
  readonly capabilities = ['my-capability'];

  async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    this.setStatus('busy');
    try {
      const result = await this.doWork(input);
      this.setStatus('ready');
      return Result.ok(result);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error);
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({});
  }
}
```

## Built-in Agent Types (Future)

| Agent | Capability | Description |
|-------|-----------|-------------|
| Script Agent | `script.generation` | Generates video scripts |
| Voice Agent | `voice.synthesis` | Text-to-speech generation |
| Video Agent | `video.composition` | Composes final video |
| Asset Agent | `asset.generation` | Generates images/assets |
| Research Agent | `research` | Topic research |
| SEO Agent | `seo.optimization` | Title/tag optimization |
