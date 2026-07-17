import { ID } from '../../core/types';
import { Optional } from '../../core/types/Optional';

export interface IRepository<T, TCreateInput, TUpdateInput> {
  findById(id: ID): Promise<Optional<T>>;
  findAll(filter?: Record<string, unknown>): Promise<T[]>;
  create(input: TCreateInput): Promise<T>;
  update(id: ID, input: TUpdateInput): Promise<T>;
  delete(id: ID): Promise<boolean>;
  count(filter?: Record<string, unknown>): Promise<number>;
}
