import { IEvent } from '../../core/event-bus';
import { ID, Timestamp, JSON } from '../../core/types';

export const SCRIPT_EVENTS = {
  CREATED: 'script.created',
  UPDATED: 'script.updated',
  GENERATED: 'script.generated',
  APPROVED: 'script.approved',
  REJECTED: 'script.rejected',
} as const;

export class ScriptCreatedEvent implements IEvent {
  public readonly eventName = SCRIPT_EVENTS.CREATED;
  public readonly version = 1;
  public readonly timestamp: Timestamp;

  constructor(
    public readonly aggregateId: ID,
    public readonly aggregateType = 'script',
    public readonly correlationId: string,
    public readonly projectId: ID,
    public readonly causationId?: string,
    public readonly metadata?: JSON
  ) {
    this.timestamp = Date.now();
  }
}

export class ScriptGeneratedEvent implements IEvent {
  public readonly eventName = SCRIPT_EVENTS.GENERATED;
  public readonly version = 1;
  public readonly timestamp: Timestamp;

  constructor(
    public readonly aggregateId: ID,
    public readonly aggregateType = 'script',
    public readonly correlationId: string,
    public readonly projectId: ID,
    public readonly content: string,
    public readonly causationId?: string,
    public readonly metadata?: JSON
  ) {
    this.timestamp = Date.now();
  }
}

export class ScriptApprovedEvent implements IEvent {
  public readonly eventName = SCRIPT_EVENTS.APPROVED;
  public readonly version = 1;
  public readonly timestamp: Timestamp;

  constructor(
    public readonly aggregateId: ID,
    public readonly aggregateType = 'script',
    public readonly correlationId: string,
    public readonly projectId: ID,
    public readonly causationId?: string,
    public readonly metadata?: JSON
  ) {
    this.timestamp = Date.now();
  }
}
