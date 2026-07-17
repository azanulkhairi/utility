import { IEvent, IEventHandler } from './IEvent';

export interface IEventBus {
  publish<T extends IEvent>(event: T): Promise<void>;
  subscribe<T extends IEvent>(eventName: string, handler: IEventHandler<T>): void;
  unsubscribe<T extends IEvent>(eventName: string, handler: IEventHandler<T>): void;
  clear(): void;
}
