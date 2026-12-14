import type { InputFormat, Pipeline, ProcessResult } from '../image-engine/types';

export interface AssetBlob {
  id: string;
  blob: Blob;
}

export type WorkerRequest =
  | { type: 'process'; file: Blob; pipeline: Pipeline; assets: AssetBlob[] }
  | { type: 'thumb'; file: Blob; size: number }
  | { type: 'preview'; file: Blob; maxSize: number };

export interface ThumbResult {
  blob: Blob;
  width: number;
  height: number;
  format: InputFormat | null;
}

export interface PreviewResult {
  bitmap: ImageBitmap;
  /** Full-resolution (oriented) size of the original. */
  width: number;
  height: number;
  /** Size of the proxy bitmap. */
  previewWidth: number;
  previewHeight: number;
  format: InputFormat | null;
}

export type WorkerResultMap = {
  process: ProcessResult;
  thumb: ThumbResult;
  preview: PreviewResult;
};

export interface WorkerEnvelope {
  taskId: number;
  request: WorkerRequest;
}

export type WorkerReply =
  | { taskId: number; ok: true; result: unknown }
  | { taskId: number; ok: false; error: string; aborted?: boolean };
