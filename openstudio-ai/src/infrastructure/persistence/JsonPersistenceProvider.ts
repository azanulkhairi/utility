import { IPersistenceProvider } from './IPersistenceProvider';
import { Result } from '../../core/types';
import * as fs from 'fs';
import * as path from 'path';

export class JsonPersistenceProvider<T extends { id: string }, TCreateInput, TUpdateInput>
  implements IPersistenceProvider<T, TCreateInput, TUpdateInput>
{
  private data: T[] = [];
  private loaded = false;

  constructor(
    private readonly filePath: string,
    private readonly createEntity: (input: TCreateInput, id: string) => T,
    private readonly applyUpdate: (entity: T, input: TUpdateInput) => T
  ) {}

  public async findAll(filter?: Record<string, unknown>): Promise<Result<T[]>> {
    await this.ensureLoaded();

    if (!filter || Object.keys(filter).length === 0) {
      return Result.ok([...this.data]);
    }

    const filtered = this.data.filter((entity) => {
      return Object.entries(filter).every(([key, value]) => {
        return (entity as unknown as Record<string, unknown>)[key] === value;
      });
    });

    return Result.ok(filtered);
  }

  public async findById(id: string): Promise<Result<T | null>> {
    await this.ensureLoaded();
    const entity = this.data.find((e) => e.id === id) || null;
    return Result.ok(entity);
  }

  public async create(input: TCreateInput): Promise<Result<T>> {
    await this.ensureLoaded();

    const id = this.generateId();
    const entity = this.createEntity(input, id);
    this.data.push(entity);
    await this.persist();

    return Result.ok(entity);
  }

  public async update(id: string, input: TUpdateInput): Promise<Result<T>> {
    await this.ensureLoaded();

    const index = this.data.findIndex((e) => e.id === id);
    if (index === -1) {
      return Result.fail(new Error(`Entity with id ${id} not found`));
    }

    this.data[index] = this.applyUpdate(this.data[index], input);
    await this.persist();

    return Result.ok(this.data[index]);
  }

  public async delete(id: string): Promise<Result<boolean>> {
    await this.ensureLoaded();

    const index = this.data.findIndex((e) => e.id === id);
    if (index === -1) {
      return Result.ok(false);
    }

    this.data.splice(index, 1);
    await this.persist();

    return Result.ok(true);
  }

  public async clear(): Promise<Result<void>> {
    this.data = [];
    await this.persist();
    return Result.ok<void>();
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;

    try {
      if (fs.existsSync(this.filePath)) {
        const content = fs.readFileSync(this.filePath, 'utf-8');
        this.data = JSON.parse(content);
      }
      this.loaded = true;
    } catch (error) {
      throw new Error(`Failed to load persistence file: ${error}`);
    }
  }

  private async persist(): Promise<void> {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf-8');
  }

  private generateId(): string {
    return `entity_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
}
