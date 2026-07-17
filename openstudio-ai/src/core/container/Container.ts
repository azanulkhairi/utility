import { IContainer, Lifecycle } from './IContainer';
import { Constructor } from '../types';

interface Registration<T = unknown> {
  implementation: Constructor<T>;
  lifecycle: Lifecycle;
  instance?: T;
}

export class Container implements IContainer {
  private readonly registrations = new Map<string | symbol, Registration>();
  private readonly parent: Container | null = null;

  constructor(parent?: Container) {
    this.parent = parent ?? null;
  }

  public register<T>(
    token: string | symbol | Constructor<T>,
    implementation: Constructor<T>,
    lifecycle: Lifecycle = 'transient'
  ): void {
    const key = this.resolveKey(token);
    this.registrations.set(key, { implementation, lifecycle });
  }

  public resolve<T>(token: string | symbol | Constructor<T>): T {
    const key = this.resolveKey(token);
    const registration = this.registrations.get(key) ?? this.parent?.registrations.get(key);

    if (!registration) {
      throw new Error(`No registration found for token: ${String(key)}`);
    }

    if (registration.lifecycle === 'singleton') {
      if (!registration.instance) {
        registration.instance = this.createInstance(registration.implementation);
      }
      return registration.instance as T;
    }

    return this.createInstance(registration.implementation) as T;
  }

  public isRegistered(token: string | symbol | Constructor): boolean {
    const key = this.resolveKey(token);
    return this.registrations.has(key) || (this.parent?.isRegistered(token) ?? false);
  }

  public clear(): void {
    this.registrations.clear();
  }

  public createScope(): IContainer {
    return new Container(this);
  }

  private resolveKey(token: string | symbol | Constructor): string | symbol {
    if (typeof token === 'function') {
      return token.name || Symbol('anonymous');
    }
    return token;
  }

  private createInstance<T>(implementation: Constructor<T>): T {
    const params = this.resolveConstructorParams(implementation);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return new (implementation as any)(...params);
  }

  private resolveConstructorParams<T>(implementation: Constructor<T>): unknown[] {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const getMetadata = (Reflect as any).getMetadata;
    const paramTypes: Constructor[] = getMetadata?.('design:paramtypes', implementation) ?? [];
    return paramTypes.map((param) => this.resolve(param));
  }
}
