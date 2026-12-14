import { drawGeometry, editGeometry } from '../../image-engine/crop/geometry';
import { applyAdjustments, isNeutral } from '../../image-engine/filters/adjust';
import type { Adjustments, Ctx2D, EditOps } from '../../image-engine/types';

/**
 * Render the editing preview from the proxy bitmap. Non-destructive: the
 * original file is never re-encoded while editing — only `ops` change, and the
 * original is processed once on export.
 */
export function renderEditPreview(
  target: HTMLCanvasElement,
  bitmap: ImageBitmap,
  ops: EditOps,
  opts: { applyCrop: boolean; applyAdjust: boolean },
): { frameW: number; frameH: number } {
  const geomOps = opts.applyCrop ? ops : { ...ops, crop: null };
  const g = editGeometry(bitmap.width, bitmap.height, geomOps);
  if (target.width !== g.outW || target.height !== g.outH) {
    target.width = g.outW;
    target.height = g.outH;
  }
  const ctx = target.getContext('2d', { willReadFrequently: opts.applyAdjust && !isNeutral(ops.adjust) }) as Ctx2D;
  ctx.clearRect(0, 0, target.width, target.height);
  drawGeometry(ctx, bitmap, geomOps);
  if (opts.applyAdjust && !isNeutral(ops.adjust)) {
    const img = ctx.getImageData(0, 0, target.width, target.height);
    applyAdjustments(img.data, target.width, target.height, ops.adjust);
    ctx.putImageData(img, 0, 0);
  }
  return { frameW: g.frameW, frameH: g.frameH };
}

/** Small preview tiles for the filter picker. */
export function filterThumb(bitmap: ImageBitmap, adjust: Adjustments, size = 112): string {
  const s = size / Math.max(bitmap.width, bitmap.height);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bitmap.width * s));
  c.height = Math.max(1, Math.round(bitmap.height * s));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  applyAdjustments(img.data, c.width, c.height, adjust);
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/jpeg', 0.8);
}
