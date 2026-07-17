import { IEvent } from '../../core/event-bus';
import { ID, Timestamp, JSON } from '../../core/types';

export const PROJECT_EVENTS = {
  CREATED: 'project.created',
  UPDATED: 'project.updated',
  DELETED: 'project.deleted',
  STATUS_CHANGED: 'project.status.changed',
  ARCHIVED: 'project.archived',
} as const;

export class ProjectCreatedEvent implements IEvent {
  public readonly eventName = PROJECT_EVENTS.CREATED;
  public readonly version = 1;
  public readonly timestamp: Timestamp;

  constructor(
    public readonly aggregateId: ID,
    public readonly aggregateType = 'project',
    public readonly correlationId: string,
    public readonly causationId?: string,
    public readonly metadata?: JSON
  ) {
    this.timestamp = Date.now();
  }
}

export class ProjectUpdatedEvent implements IEvent {
  public readonly eventName = PROJECT_EVENTS.UPDATED;
  public readonly version = 1;
  public readonly timestamp: Timestamp;

  constructor(
    public readonly aggregateId: ID,
    public readonly aggregateType = 'project',
    public readonly correlationId: string,
    public readonly causationId?: string,
    public readonly metadata?: JSON
  ) {
    this.timestamp = Date.now();
  }
}

export class ProjectStatusChangedEvent implements IEvent {
  public readonly eventName = PROJECT_EVENTS.STATUS_CHANGED;
  public readonly version = 1;
  public readonly timestamp: Timestamp;

  constructor(
    public readonly aggregateId: ID,
    public readonly aggregateType = 'project',
    public readonly correlationId: string,
    public readonly previousStatus: string,
    public readonly newStatus: string,
    public readonly causationId?: string,
    public readonly metadata?: JSON
  ) {
    this.timestamp = Date.now();
  }
}
