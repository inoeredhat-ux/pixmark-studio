import type { Ctx2D, Drawable, EditOps, Rect } from '../types';

/** Size of the frame after 90° rotations. */
export function orientedSize(w: number, h: number, rotate90: number): { w: number; h: number } {
  return rotate90 === 90 || rotate90 === 270 ? { w: h, h: w } : { w, h };
}

/** Zoom factor needed so an image rotated by `deg` still covers its W×H frame. */
export function fillScale(w: number, h: number, deg: number): number {
  if (!deg) return 1;
  const r = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  return Math.max((w * c + h * s) / w, (w * s + h * c) / h);
}

export function clampCrop(crop: Rect): Rect {
  const x = Math.min(Math.max(crop.x, 0), 1);
  const y = Math.min(Math.max(crop.y, 0), 1);
  const w = Math.min(Math.max(crop.w, 0.001), 1 - x);
  const h = Math.min(Math.max(crop.h, 0.001), 1 - y);
  return { x, y, w, h };
}

export interface EditGeometry {
  frameW: number;
  frameH: number;
  /** Crop rectangle in frame pixels. */
  crop: Rect;
  outW: number;
  outH: number;
}

export function editGeometry(srcW: number, srcH: number, ops: Pick<EditOps, 'rotate90' | 'crop'>): EditGeometry {
  const f = orientedSize(srcW, srcH, ops.rotate90);
  const c = ops.crop ? clampCrop(ops.crop) : { x: 0, y: 0, w: 1, h: 1 };
  const crop = {
    x: Math.round(c.x * f.w),
    y: Math.round(c.y * f.h),
    w: Math.max(1, Math.round(c.w * f.w)),
    h: Math.max(1, Math.round(c.h * f.h)),
  };
  crop.w = Math.min(crop.w, f.w - crop.x);
  crop.h = Math.min(crop.h, f.h - crop.y);
  return { frameW: f.w, frameH: f.h, crop, outW: Math.max(1, crop.w), outH: Math.max(1, crop.h) };
}

export function isGeometryIdentity(ops: Pick<EditOps, 'rotate90' | 'flipH' | 'flipV' | 'angle' | 'crop'>): boolean {
  const c = ops.crop;
  const noCrop = !c || (c.x <= 0 && c.y <= 0 && c.w >= 1 && c.h >= 1);
  return ops.rotate90 === 0 && !ops.flipH && !ops.flipV && !ops.angle && noCrop;
}

/**
 * Draw `src` with rotation / flip / free-rotation / crop applied in a single
 * resampling pass. `ctx` must belong to a canvas of size geometry.outW×outH
 * (multiplied by `scale` when drawing a scaled preview).
 */
export function drawGeometry(
  ctx: Ctx2D,
  src: Drawable,
  ops: Pick<EditOps, 'rotate90' | 'flipH' | 'flipV' | 'angle' | 'crop'>,
  scale = 1,
): EditGeometry {
  const g = editGeometry(src.width, src.height, ops);
  const s = fillScale(g.frameW, g.frameH, ops.angle);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(scale, scale);
  ctx.translate(-g.crop.x, -g.crop.y);
  ctx.translate(g.frameW / 2, g.frameH / 2);
  if (ops.angle) ctx.rotate((ops.angle * Math.PI) / 180);
  if (s !== 1) ctx.scale(s, s);
  ctx.scale(ops.flipH ? -1 : 1, ops.flipV ? -1 : 1);
  if (ops.rotate90) ctx.rotate((ops.rotate90 * Math.PI) / 180);
  ctx.drawImage(src as CanvasImageSource, -src.width / 2, -src.height / 2);
  ctx.restore();
  return g;
}

/** Map an EXIF orientation value (1..8) to the equivalent rotate/flip ops. */
export function exifToOps(orientation: number): Pick<EditOps, 'rotate90' | 'flipH' | 'flipV'> {
  switch (orientation) {
    case 2:
      return { rotate90: 0, flipH: true, flipV: false };
    case 3:
      return { rotate90: 180, flipH: false, flipV: false };
    case 4:
      return { rotate90: 0, flipH: false, flipV: true };
    case 5:
      return { rotate90: 90, flipH: true, flipV: false };
    case 6:
      return { rotate90: 90, flipH: false, flipV: false };
    case 7:
      return { rotate90: 270, flipH: true, flipV: false };
    case 8:
      return { rotate90: 270, flipH: false, flipV: false };
    default:
      return { rotate90: 0, flipH: false, flipV: false };
  }
}
