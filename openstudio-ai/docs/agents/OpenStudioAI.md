# OpenStudioAI (Main Entry Point)

**File:** `src/index.ts`

## Identity

| Field | Value |
|-------|-------|
| **Class** | `OpenStudioAI` |
| **Implements** | `IOrchestrator` |
| **Version** | `0.1.0` |

## Purpose

`OpenStudioAI` is the **main application class** and entry point. It's a dependency injection container that initializes and wires together all core services:

| Service | Interface | Implementation |
|---------|-----------|----------------|
| Logger | `ILogger` | `ConsoleLogger` |
| Event Bus | `IEventBus` | `EventBus` |
| Config | `IConfigLoader` | `ConfigLoader` |
| Cache | `ICacheProvider` | `FileCacheProvider` |
| Storage | `IStorageProvider` | `LocalStorageProvider` |
| Agent Registry | `IAgentRegistry` | `AgentRegistry` |
| Plugin Registry | `IPluginRegistry` | `PluginRegistry` |
| Workflow Engine | `IWorkflowEngine` | `WorkflowEngine` |

## How It Works

### Initialization

```typescript
const app = new OpenStudioAI();
await app.initialize();  // Loads config, registers DI dependencies
```

1. Create all service instances in constructor
2. `initialize()` loads configuration and registers dependencies in the IoC container
3. After initialization, `getHealth()` returns component health statuses

### Health Check

Returns `OrchestratorHealth`:
- `status`: `healthy` | `degraded` | `unhealthy`
- `version`: `0.1.0`
- `uptime`: milliseconds since construction
- `components`: per-component health status

### Shutdown

```typescript
await app.shutdown();
```

## What It Exports

The `index.ts` re-exports the entire public API:
- Core: `Container`, `EventBus`, `Logger`, `Result`, types
- Domain entities: `IProject`, `IScript`, `IScene`, `IAsset`
- Domain events: `ProjectEvents`, `ScriptEvents`, `RenderEvents`
- Use case interfaces: `IProjectUseCase`, `IScriptUseCase`, `IRenderUseCase`
- Infrastructure: `ConfigLoader`, `FileCacheProvider`, `LocalStorageProvider`
- Agents: BaseAgent, contracts, registry
- Workflow: WorkflowEngine, ProductionWorkflow
- Renderer
- Plugins: Plugin contracts and registry
