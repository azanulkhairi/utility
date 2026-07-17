import { IEventBus } from './IEventBus';
import { IEvent, IEventHandler } from './IEvent';

export class EventBus implements IEventBus {
  private readonly handlers = new Map<string, Set<IEventHandler>>();

  public async publish<T extends IEvent>(event: T): Promise<void> {
    const eventHandlers = this.handlers.get(event.eventName);
    if (!eventHandlers) {
      return;
    }

    const promises: Promise<void>[] = [];
    for (const handler of eventHandlers) {
      const result = handler.handle(event);
      if (result instanceof Promise) {
        promises.push(result);
      }
    }

    if (promises.length > 0) {
      await Promise.all(promises);
    }
  }

  public subscribe<T extends IEvent>(eventName: string, handler: IEventHandler<T>): void {
    if (!this.handlers.has(eventName)) {
      this.handlers.set(eventName, new Set());
    }
    this.handlers.get(eventName)!.add(handler as IEventHandler);
  }

  public unsubscribe<T extends IEvent>(eventName: string, handler: IEventHandler<T>): void {
    const eventHandlers = this.handlers.get(eventName);
    if (eventHandlers) {
      eventHandlers.delete(handler as IEventHandler);
      if (eventHandlers.size === 0) {
        this.handlers.delete(eventName);
      }
    }
  }

  public clear(): void {
    this.handlers.clear();
  }
}
