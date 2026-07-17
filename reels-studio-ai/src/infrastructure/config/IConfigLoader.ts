import { JSON } from '../../core/types';

export interface IConfigLoader {
  load(configPath?: string): Promise<JSON>;
  get<T>(key: string, defaultValue?: T): T;
  getAll(): JSON;
  reload(): Promise<void>;
}
