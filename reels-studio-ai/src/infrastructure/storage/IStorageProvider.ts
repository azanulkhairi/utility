import { Result } from '../../core/types';

export interface IStorageProvider {
  write(filePath: string, data: Buffer | string): Promise<Result<void>>;
  read(filePath: string): Promise<Result<Buffer>>;
  delete(filePath: string): Promise<Result<boolean>>;
  exists(filePath: string): Promise<boolean>;
  copy(source: string, destination: string): Promise<Result<void>>;
  move(source: string, destination: string): Promise<Result<void>>;
  list(directory: string): Promise<Result<string[]>>;
  ensureDirectory(directory: string): Promise<Result<void>>;
  getSize(filePath: string): Promise<Result<number>>;
  getFreeSpace(): Promise<Result<number>>;
}
