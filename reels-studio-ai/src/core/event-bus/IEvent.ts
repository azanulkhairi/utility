import { JSON, Timestamp } from '../types';

export interface IEvent {
  readonly eventName: string;
  readonly aggregateId: string;
  readonly aggregateType: string;
  readonly version: number;
  readonly timestamp: Timestamp;
  readonly correlationId: string;
  readonly causationId?: string;
  readonly metadata?: JSON;
}

export interface IEventHandler<T extends IEvent = IEvent> {
  handle(event: T): Promise<void> | void;
}
