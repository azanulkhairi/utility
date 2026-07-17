import { IPluginRegistry } from './IPluginRegistry';
import { IPlugin, PluginStatus } from '../contracts/IPlugin';
import { IPluginManifest } from '../contracts/IPluginManifest';
import { Result } from '../../core/types';
import * as fs from 'fs';
import * as path from 'path';

export class PluginRegistry implements IPluginRegistry {
  private readonly plugins = new Map<string, IPlugin>();

  public async register(plugin: IPlugin): Promise<Result<void>> {
    if (this.plugins.has(plugin.manifest.id)) {
      return Result.fail(new Error(`Plugin ${plugin.manifest.id} is already registered`));
    }

    this.plugins.set(plugin.manifest.id, plugin);
    return Result.ok<void>();
  }

  public async unregister(pluginId: string): Promise<Result<void>> {
    const plugin = this.plugins.get(pluginId);
    if (!plugin) {
      return Result.fail(new Error(`Plugin ${pluginId} is not registered`));
    }

    if (plugin.getStatus() === 'active') {
      await plugin.deactivate();
    }

    await plugin.shutdown();
    this.plugins.delete(pluginId);
    return Result.ok<void>();
  }

  public async get(pluginId: string): Promise<Result<IPlugin>> {
    const plugin = this.plugins.get(pluginId);
    if (!plugin) {
      return Result.fail(new Error(`Plugin ${pluginId} not found`));
    }
    return Result.ok(plugin);
  }

  public async getAll(): Promise<Result<IPlugin[]>> {
    return Result.ok(Array.from(this.plugins.values()));
  }

  public async findByHook(hookName: string): Promise<Result<IPlugin[]>> {
    const matching = Array.from(this.plugins.values()).filter((plugin) =>
      plugin.manifest.hooks.includes(hookName)
    );
    return Result.ok(matching);
  }

  public async activatePlugin(pluginId: string): Promise<Result<void>> {
    const plugin = this.plugins.get(pluginId);
    if (!plugin) {
      return Result.fail(new Error(`Plugin ${pluginId} not found`));
    }
    return plugin.activate();
  }

  public async deactivatePlugin(pluginId: string): Promise<Result<void>> {
    const plugin = this.plugins.get(pluginId);
    if (!plugin) {
      return Result.fail(new Error(`Plugin ${pluginId} not found`));
    }
    return plugin.deactivate();
  }

  public async getPluginStatus(pluginId: string): Promise<Result<PluginStatus>> {
    const plugin = this.plugins.get(pluginId);
    if (!plugin) {
      return Result.fail(new Error(`Plugin ${pluginId} not found`));
    }
    return Result.ok(plugin.getStatus());
  }

  public async isRegistered(pluginId: string): Promise<boolean> {
    return this.plugins.has(pluginId);
  }

  public async getRegisteredCount(): Promise<number> {
    return this.plugins.size;
  }

  public async loadFromDirectory(directory: string): Promise<Result<IPlugin[]>> {
    const loaded: IPlugin[] = [];

    if (!fs.existsSync(directory)) {
      return Result.ok(loaded);
    }

    const entries = fs.readdirSync(directory, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;

      const pluginDir = path.join(directory, entry.name);
      const manifestPath = path.join(pluginDir, 'plugin.json');

      if (!fs.existsSync(manifestPath)) continue;

      try {
        const manifestContent = fs.readFileSync(manifestPath, 'utf-8');
        const manifest: IPluginManifest = JSON.parse(manifestContent);

        const pluginPath = path.join(pluginDir, manifest.entryPoint);
        if (fs.existsSync(pluginPath)) {
          // eslint-disable-next-line @typescript-eslint/no-var-requires
          const PluginClass = require(pluginPath).default;
          if (PluginClass) {
            const plugin: IPlugin = new PluginClass();
            this.plugins.set(plugin.manifest.id, plugin);
            loaded.push(plugin);
          }
        }
      } catch (error) {
        console.warn(`Failed to load plugin from ${pluginDir}: ${error}`);
      }
    }

    return Result.ok(loaded);
  }
}
