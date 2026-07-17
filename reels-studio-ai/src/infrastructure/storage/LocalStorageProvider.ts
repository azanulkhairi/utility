import { IStorageProvider } from './IStorageProvider';
import { Result } from '../../core/types';
import * as fs from 'fs';
import * as path from 'path';

export class LocalStorageProvider implements IStorageProvider {
  constructor(private readonly basePath: string = '.') {}

  public async write(filePath: string, data: Buffer | string): Promise<Result<void>> {
    const fullPath = path.join(this.basePath, filePath);

    try {
      await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.promises.writeFile(fullPath, data);
      return Result.ok<void>();
    } catch (error) {
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public async read(filePath: string): Promise<Result<Buffer>> {
    const fullPath = path.join(this.basePath, filePath);

    try {
      const data = await fs.promises.readFile(fullPath);
      return Result.ok(data);
    } catch (error) {
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public async delete(filePath: string): Promise<Result<boolean>> {
    const fullPath = path.join(this.basePath, filePath);

    try {
      if (!fs.existsSync(fullPath)) {
        return Result.ok(false);
      }
      await fs.promises.unlink(fullPath);
      return Result.ok(true);
    } catch (error) {
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public async exists(filePath: string): Promise<boolean> {
    const fullPath = path.join(this.basePath, filePath);
    return fs.existsSync(fullPath);
  }

  public async copy(source: string, destination: string): Promise<Result<void>> {
    const fullSource = path.join(this.basePath, source);
    const fullDest = path.join(this.basePath, destination);

    try {
      await fs.promises.mkdir(path.dirname(fullDest), { recursive: true });
      await fs.promises.copyFile(fullSource, fullDest);
      return Result.ok<void>();
    } catch (error) {
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public async move(source: string, destination: string): Promise<Result<void>> {
    const fullSource = path.join(this.basePath, source);
    const fullDest = path.join(this.basePath, destination);

    try {
      await fs.promises.mkdir(path.dirname(fullDest), { recursive: true });
      await fs.promises.rename(fullSource, fullDest);
      return Result.ok<void>();
    } catch (error) {
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public async list(directory: string): Promise<Result<string[]>> {
    const fullPath = path.join(this.basePath, directory);

    try {
      if (!fs.existsSync(fullPath)) {
        return Result.ok([]);
      }
      const entries = await fs.promises.readdir(fullPath);
      return Result.ok(entries);
    } catch (error) {
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public async ensureDirectory(directory: string): Promise<Result<void>> {
    const fullPath = path.join(this.basePath, directory);

    try {
      await fs.promises.mkdir(fullPath, { recursive: true });
      return Result.ok<void>();
    } catch (error) {
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public async getSize(filePath: string): Promise<Result<number>> {
    const fullPath = path.join(this.basePath, filePath);

    try {
      const stat = await fs.promises.stat(fullPath);
      return Result.ok(stat.size);
    } catch (error) {
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public async getFreeSpace(): Promise<Result<number>> {
    try {
      const stat = await fs.promises.statfs(this.basePath);
      return Result.ok(stat.bsize * stat.bfree);
    } catch {
      return Result.ok(Number.MAX_SAFE_INTEGER);
    }
  }
}
