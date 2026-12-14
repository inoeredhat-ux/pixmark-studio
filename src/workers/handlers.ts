import { sniffBlob } from '../image-engine/conversion/format';
import { processImage } from '../image-engine/pipeline';
import { drawResampled, release } from '../image-engine/resize/resize';
import type { AssetMap, Ctx2D, Drawable, EngineCanvas, EngineEnv } from '../image-engine/types';
import type { AssetBlob, PreviewResult, ThumbResult, WorkerRequest } from './protocol';

/** Decoded logo assets are immutable per id, so they can be cached between jobs. */
const assetCache = new Map<string, { image: Drawable; close(): void }>();
const ASSET_CACHE_LIMIT = 24;

async function resolveAssets(env: EngineEnv, assets: AssetBlob[]): Promise<AssetMap> {
  const map: AssetMap = new Map();
  for (const a of assets) {
    let entry = assetCache.get(a.id);
    if (!entry) {
      const d = await env.decode(a.blob);
      entry = { image: d.image, close: () => d.close() };
      assetCache.set(a.id, entry);
      while (assetCache.size > ASSET_CACHE_LIMIT) {
        const first = assetCache.keys().next().value as string;
        assetCache.get(first)?.close();
        assetCache.delete(first);
      }
    }
    map.set(a.id, entry.image);
  }
  return map;
}

function fit(w: number, h: number, max: number) {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

async function scaled(env: EngineEnv, file: Blob, max: number) {
  const decoded = await env.decode(file);
  try {
    const size = fit(decoded.width, decoded.height, max);
    const canvas = env.createCanvas(size.w, size.h);
    const ctx = canvas.getContext('2d') as Ctx2D;
    drawResampled(ctx, decoded.image, { x: 0, y: 0, w: decoded.width, h: decoded.height }, { x: 0, y: 0, w: size.w, h: size.h }, env.createCanvas);
    return { canvas, width: decoded.width, height: decoded.height, size };
  } finally {
    decoded.close();
  }
}

async function toBitmap(canvas: EngineCanvas): Promise<ImageBitmap> {
  const c = canvas as unknown as OffscreenCanvas;
  if (typeof c.transferToImageBitmap === 'function') return c.transferToImageBitmap();
  return createImageBitmap(canvas as unknown as HTMLCanvasElement);
}

export async function handleRequest(
  env: EngineEnv,
  req: WorkerRequest,
  signal?: AbortSignal,
): Promise<{ result: unknown; transfer: Transferable[] }> {
  switch (req.type) {
    case 'process': {
      const assets = await resolveAssets(env, req.assets);
      const result = await processImage(env, req.file, req.pipeline, assets, signal);
      return { result, transfer: [] };
    }
    case 'thumb': {
      const format = await sniffBlob(req.file);
      if (!format) throw new Error('Unsupported or corrupted image file.');
      const s = await scaled(env, req.file, req.size);
      const blob = await env.encode(s.canvas, 'image/jpeg', 0.78);
      release(s.canvas);
      const result: ThumbResult = { blob, width: s.width, height: s.height, format };
      return { result, transfer: [] };
    }
    case 'preview': {
      const format = await sniffBlob(req.file);
      if (!format) throw new Error('Unsupported or corrupted image file.');
      const s = await scaled(env, req.file, req.maxSize);
      const bitmap = await toBitmap(s.canvas);
      release(s.canvas);
      const result: PreviewResult = {
        bitmap,
        width: s.width,
        height: s.height,
        previewWidth: s.size.w,
        previewHeight: s.size.h,
        format,
      };
      return { result, transfer: [bitmap] };
    }
  }
}
