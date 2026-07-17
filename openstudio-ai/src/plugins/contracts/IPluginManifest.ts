export interface IPluginManifest {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly author: string;
  readonly license: string;
  readonly entryPoint: string;
  readonly dependencies: string[];
  readonly optionalDependencies: string[];
  readonly hooks: string[];
  readonly permissions: PluginPermission[];
  readonly configSchema: Record<string, unknown>;
}

export type PluginPermission =
  | 'storage.read'
  | 'storage.write'
  | 'network'
  | 'process.spawn'
  | 'file.system'
  | 'agent.register'
  | 'workflow.modify'
  | 'render.access'
  | 'event.subscribe'
  | 'event.publish';
