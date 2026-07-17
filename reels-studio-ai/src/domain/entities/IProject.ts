import { ID, Timestamp, JSON } from '../../core/types';

export type ProjectStatus = 'draft' | 'active' | 'paused' | 'completed' | 'failed' | 'archived';

export type ProjectPlatform = 'youtube' | 'tiktok' | 'instagram' | 'facebook' | 'custom';

export interface IProject {
  readonly id: ID;
  readonly name: string;
  readonly description: string;
  readonly status: ProjectStatus;
  readonly platform: ProjectPlatform;
  readonly tags: string[];
  readonly version: number;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
  readonly metadata: JSON;
}

export interface ICreateProjectInput {
  name: string;
  description?: string;
  platform?: ProjectPlatform;
  tags?: string[];
  metadata?: JSON;
}

export interface IUpdateProjectInput {
  name?: string;
  description?: string;
  status?: ProjectStatus;
  tags?: string[];
  metadata?: JSON;
}
