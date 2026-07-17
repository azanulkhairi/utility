import { ID, Timestamp, JSON } from '../../core/types';

export type ScriptStatus = 'draft' | 'generated' | 'reviewed' | 'approved' | 'rejected';

export type ScriptSectionType = 'hook' | 'intro' | 'body' | 'outro' | 'cta';

export interface IScriptSection {
  readonly type: ScriptSectionType;
  readonly content: string;
  readonly duration: number;
  readonly order: number;
}

export interface IScript {
  readonly id: ID;
  readonly projectId: ID;
  readonly title: string;
  readonly content: string;
  readonly sections: IScriptSection[];
  readonly status: ScriptStatus;
  readonly wordCount: number;
  readonly estimatedDuration: number;
  readonly keywords: string[];
  readonly version: number;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
  readonly metadata: JSON;
}

export interface ICreateScriptInput {
  projectId: ID;
  title: string;
  content?: string;
  sections?: IScriptSection[];
  keywords?: string[];
  metadata?: JSON;
}

export interface IUpdateScriptInput {
  title?: string;
  content?: string;
  sections?: IScriptSection[];
  status?: ScriptStatus;
  keywords?: string[];
  metadata?: JSON;
}
