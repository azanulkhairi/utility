import { Constructor } from '../types';

export type Lifecycle = 'singleton' | 'transient' | 'scoped';

export interface IDependencyDescriptor<T = unknown> {
  token: string | symbol | Constructor<T>;
  implementation: Constructor<T>;
  lifecycle: Lifecycle;
}

export interface IContainer {
  register<T>(token: string | symbol | Constructor<T>, implementation: Constructor<T>, lifecycle?: Lifecycle): void;
  resolve<T>(token: string | symbol | Constructor<T>): T;
  isRegistered(token: string | symbol | Constructor): boolean;
  clear(): void;
  createScope(): IContainer;
}
