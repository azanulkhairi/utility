import { IConfigLoader } from './IConfigLoader';
import { JSON } from '../../core/types';
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';

export class ConfigLoader implements IConfigLoader {
  private config: JSON = {};
  private loaded = false;

  constructor(
    private readonly configDirectory: string = 'config',
    private readonly nodeEnv: string = process.env.NODE_ENV || 'development'
  ) {}

  public async load(configPath?: string): Promise<JSON> {
    if (this.loaded) {
      return this.config;
    }

    const defaultConfigPath = configPath || path.join(this.configDirectory, 'default.yaml');

    if (fs.existsSync(defaultConfigPath)) {
      const defaultConfig = await this.readYamlFile(defaultConfigPath);
      this.config = this.mergeConfig(this.config, defaultConfig);
    }

    const envConfigPath = path.join(this.configDirectory, `${this.nodeEnv}.yaml`);
    if (fs.existsSync(envConfigPath)) {
      const envConfig = await this.readYamlFile(envConfigPath);
      this.config = this.mergeConfig(this.config, envConfig);
    }

    const localConfigPath = path.join(this.configDirectory, 'local.yaml');
    if (fs.existsSync(localConfigPath)) {
      const localConfig = await this.readYamlFile(localConfigPath);
      this.config = this.mergeConfig(this.config, localConfig);
    }

    this.loaded = true;
    return this.config;
  }

  public get<T>(key: string, defaultValue?: T): T {
    const keys = key.split('.');
    let value: unknown = this.config;

    for (const k of keys) {
      if (value === null || value === undefined || typeof value !== 'object') {
        return defaultValue as T;
      }
      value = (value as Record<string, unknown>)[k];
    }

    return (value !== undefined ? value : defaultValue) as T;
  }

  public getAll(): JSON {
    return { ...this.config };
  }

  public async reload(): Promise<void> {
    this.loaded = false;
    this.config = {};
    await this.load();
  }

  private async readYamlFile(filePath: string): Promise<JSON> {
    const content = fs.readFileSync(filePath, 'utf-8');
    return yaml.load(content) as JSON;
  }

  private mergeConfig(base: JSON, override: JSON): JSON {
    const result = { ...base };

    for (const key of Object.keys(override)) {
      if (
        typeof override[key] === 'object' &&
        override[key] !== null &&
        !Array.isArray(override[key]) &&
        typeof result[key] === 'object' &&
        result[key] !== null &&
        !Array.isArray(result[key])
      ) {
        result[key] = this.mergeConfig(
          result[key] as JSON,
          override[key] as JSON
        );
      } else {
        result[key] = override[key];
      }
    }

    return result;
  }
}
