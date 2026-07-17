import { IEvent } from '../../core/event-bus';
import { ID, Timestamp, JSON } from '../../core/types';

export const RENDER_EVENTS = {
  STARTED: 'render.started',
  PROGRESS: 'render.progress',
  COMPLETED: 'render.completed',
  FAILED: 'render.failed',
  CANCELLED: 'render.cancelled',
} as const;

export class RenderStartedEvent implements IEvent {
  public readonly eventName = RENDER_EVENTS.STARTED;
  public readonly version = 1;
  public readonly timestamp: Timestamp;

  constructor(
    public readonly aggregateId: ID,
    public readonly aggregateType = 'render',
    public readonly correlationId: string,
    public readonly projectId: ID,
    public readonly causationId?: string,
    public readonly metadata?: JSON
  ) {
    this.timestamp = Date.now();
  }
}

export class RenderProgressEvent implements IEvent {
  public readonly eventName = RENDER_EVENTS.PROGRESS;
  public readonly version = 1;
  public readonly timestamp: Timestamp;

  constructor(
    public readonly aggregateId: ID,
    public readonly aggregateType = 'render',
    public readonly correlationId: string,
    public readonly projectId: ID,
    public readonly progress: number,
    public readonly stage: string,
    public readonly causationId?: string,
    public readonly metadata?: JSON
  ) {
    this.timestamp = Date.now();
  }
}

export class RenderCompletedEvent implements IEvent {
  public readonly eventName = RENDER_EVENTS.COMPLETED;
  public readonly version = 1;
  public readonly timestamp: Timestamp;

  constructor(
    public readonly aggregateId: ID,
    public readonly aggregateType = 'render',
    public readonly correlationId: string,
    public readonly projectId: ID,
    public readonly outputPath: string,
    public readonly duration: number,
    public readonly causationId?: string,
    public readonly metadata?: JSON
  ) {
    this.timestamp = Date.now();
  }
}

export class RenderFailedEvent implements IEvent {
  public readonly eventName = RENDER_EVENTS.FAILED;
  public readonly version = 1;
  public readonly timestamp: Timestamp;

  constructor(
    public readonly aggregateId: ID,
    public readonly aggregateType = 'render',
    public readonly correlationId: string,
    public readonly projectId: ID,
    public readonly error: string,
    public readonly causationId?: string,
    public readonly metadata?: JSON
  ) {
    this.timestamp = Date.now();
  }
}
