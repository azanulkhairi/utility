import { ID, Timestamp, JSON } from '../../core/types';

export type AssetType = 'image' | 'video' | 'audio' | 'font' | 'template' | 'thumbnail';

export type AssetSource = 'generated' | 'uploaded' | 'imported' | 'stock';

export type AssetStatus = 'pending' | 'processing' | 'ready' | 'failed';

export interface IAsset {
  readonly id: ID;
  readonly projectId: ID;
  readonly type: AssetType;
  readonly source: AssetSource;
  readonly status: AssetStatus;
  readonly filename: string;
  readonly mimeType: string;
  readonly size: number;
  readonly path: string;
  readonly checksum: string;
  readonly width?: number;
  readonly height?: number;
  readonly duration?: number;
  readonly version: number;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
  readonly metadata: JSON;
}

export interface ICreateAssetInput {
  projectId: ID;
  type: AssetType;
  source: AssetSource;
  filename: string;
  mimeType: string;
  path: string;
  width?: number;
  height?: number;
  duration?: number;
  metadata?: JSON;
}
