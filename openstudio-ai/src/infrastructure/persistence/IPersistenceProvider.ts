import { Result } from '../../core/types';

export interface IPersistenceProvider<T, TCreateInput, TUpdateInput> {
  findAll(filter?: Record<string, unknown>): Promise<Result<T[]>>;
  findById(id: string): Promise<Result<T | null>>;
  create(input: TCreateInput): Promise<Result<T>>;
  update(id: string, input: TUpdateInput): Promise<Result<T>>;
  delete(id: string): Promise<Result<boolean>>;
  clear(): Promise<Result<void>>;
}
