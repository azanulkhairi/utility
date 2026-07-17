# OpenStudio AI — Plugin Development Guide

## Overview

Plugins extend OpenStudio AI functionality. They have access to system services through a controlled context and can hook into events, add agents, modify workflows, and more.

## Plugin Structure

```
my-plugin/
├── plugin.json          # Manifest file
├── dist/
│   └── index.js         # Compiled entry point
├── src/
│   └── index.ts         # TypeScript source
└── package.json
```

## Manifest (`plugin.json`)

```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "description": "Extends OpenStudio AI with custom functionality",
  "author": "Your Name",
  "license": "MIT",
  "entryPoint": "dist/index.js",
  "dependencies": [],
  "optionalDependencies": [],
  "hooks": ["render.postprocessing", "script.generated"],
  "permissions": [
    "storage.read",
    "storage.write",
    "event.subscribe",
    "event.publish"
  ],
  "configSchema": {
    "apiKey": { "type": "string", "required": true },
    "model": { "type": "string", "default": "gpt-4" }
  }
}
```

## Plugin Interface

```typescript
interface IPlugin {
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
```

## Plugin Context

Access system services through `IPluginContext`:

```typescript
interface IPluginContext {
  pluginId: string;
  logger: ILogger;
  eventBus: IEventBus;
  container: IContainer;
  storage: IStorageProvider;
  cache: ICacheProvider;
  config: IConfigLoader;
  agentRegistry: IAgentRegistry;
  dataPath: string;  // Persistent storage for this plugin
  metadata: JSON;
}
```

## Available Hooks

| Hook | Trigger | Payload |
|------|---------|---------|
| `app.initialized` | System initialized | `{}` |
| `project.created` | Project created | `{ projectId }` |
| `script.generated` | Script generated | `{ scriptId, projectId }` |
| `render.completed` | Render finished | `{ renderId, outputPath }` |
| `render.preprocessing` | Before render starts | `{ renderId, config }` |
| `render.postprocessing` | After render encoding | `{ renderId, outputPath }` |
| `agent.task.completed` | Agent finished task | `{ agentId, taskId, result }` |
| `workflow.completed` | Workflow finished | `{ workflowId, executionId }` |

## Permissions

| Permission | Description |
|-----------|-------------|
| `storage.read` | Read files from storage |
| `storage.write` | Write files to storage |
| `network` | Make network requests |
| `process.spawn` | Spawn child processes |
| `file.system` | Access file system directly |
| `agent.register` | Register new agents |
| `workflow.modify` | Modify workflow definitions |
| `render.access` | Access render pipeline |
| `event.subscribe` | Subscribe to events |
| `event.publish` | Publish events |

## Example Plugin

```typescript
import { IPlugin, IPluginManifest, IPluginContext, PluginStatus } from '@plugins/index';
import { Result, JSON } from '@core/types';

export default class MyPlugin implements IPlugin {
  readonly manifest: IPluginManifest = {
    id: 'my-plugin',
    name: 'My Plugin',
    version: '1.0.0',
    description: 'Example plugin',
    author: 'You',
    license: 'MIT',
    entryPoint: 'dist/index.js',
    dependencies: [],
    optionalDependencies: [],
    hooks: ['script.generated'],
    permissions: ['event.subscribe'],
    configSchema: {},
  };

  private context!: IPluginContext;
  private status: PluginStatus = 'registered';

  async initialize(context: IPluginContext): Promise<Result<void>> {
    this.context = context;
    this.status = 'initializing';
    context.logger.info('MyPlugin initializing...');
    return Result.ok();
  }

  async activate(): Promise<Result<void>> {
    this.status = 'active';
    this.context.logger.info('MyPlugin activated');
    return Result.ok();
  }

  async deactivate(): Promise<Result<void>> {
    this.status = 'inactive';
    return Result.ok();
  }

  async shutdown(): Promise<Result<void>> {
    this.status = 'shutdown';
    return Result.ok();
  }

  async onHook(hookName: string, payload: JSON): Promise<Result<JSON>> {
    if (hookName === 'script.generated') {
      this.context.logger.info('Script generated event received', payload);
    }
    return Result.ok({ handled: true });
  }

  getStatus(): PluginStatus { return this.status; }
  getConfig(): JSON { return {}; }
  async updateConfig(config: JSON): Promise<Result<void>> { return Result.ok(); }
}
```

## Installation

Place the plugin directory in the `plugins/` directory (configurable via `config/plugin.directory`). The PluginRegistry will automatically discover and load plugins on system startup.
