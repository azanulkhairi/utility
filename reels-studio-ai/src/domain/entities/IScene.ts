import { ID, Timestamp, JSON } from '../../core/types';

export type SceneType = 'intro' | 'content' | 'transition' | 'outro';

export type SceneTransition = 'cut' | 'fade' | 'dissolve' | 'slide' | 'zoom';

export interface ISceneVisual {
  readonly backgroundType: 'solid' | 'gradient' | 'image' | 'video' | 'animation';
  readonly backgroundColor?: string;
  readonly backgroundAssetId?: ID;
  readonly overlays?: ISceneOverlay[];
}

export interface ISceneOverlay {
  readonly type: 'text' | 'image' | 'video' | 'shape' | 'effect';
  readonly position: { x: number; y: number };
  readonly size: { width: number; height: number };
  readonly zIndex: number;
  readonly opacity: number;
  readonly content: JSON;
}

export interface IScene {
  readonly id: ID;
  readonly scriptId: ID;
  readonly projectId: ID;
  readonly type: SceneType;
  readonly order: number;
  readonly duration: number;
  readonly transition: SceneTransition;
  readonly visual: ISceneVisual;
  readonly narrationText: string;
  readonly audioAssetId?: ID;
  readonly version: number;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
  readonly metadata: JSON;
}

export interface ICreateSceneInput {
  scriptId: ID;
  projectId: ID;
  type: SceneType;
  order: number;
  duration: number;
  transition?: SceneTransition;
  visual: ISceneVisual;
  narrationText: string;
  metadata?: JSON;
}

export interface IUpdateSceneInput {
  type?: SceneType;
  order?: number;
  duration?: number;
  transition?: SceneTransition;
  visual?: ISceneVisual;
  narrationText?: string;
  audioAssetId?: ID;
  metadata?: JSON;
}
