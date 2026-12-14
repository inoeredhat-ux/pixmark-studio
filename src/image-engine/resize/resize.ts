import type { Ctx2D, Drawable, EngineCanvas, Rect, ResizeOps } from '../types';

export interface ResizePlan {
  /** Output canvas size. */
  width: number;
  height: number;
  /** Source rectangle to sample. */
  src: Rect;
  /** Destination rectangle on the output canvas. */
  dst: Rect;
  /** Fill the canvas with this colour first (pad mode). */
  fill: string | null;
}

const MAX_DIM = 16384;

function clampDim(v: number): number {
  return Math.max(1, Math.min(MAX_DIM, Math.round(v)));
}

/** Pure function: compute output dimensions and sampling rectangles. */
export function planResize(srcW: number, srcH: number, ops: ResizeOps | null | undefined): ResizePlan {
  const full = { x: 0, y: 0, w: srcW, h: srcH };
  const identity: ResizePlan = { width: srcW, height: srcH, src: full, dst: { ...full }, fill: null };
  if (!ops || ops.mode === 'none') return identity;

  const simple = (w: number, h: number): ResizePlan => {
    const W = clampDim(w);
    const H = clampDim(h);
    return { width: W, height: H, src: full, dst: { x: 0, y: 0, w: W, h: H }, fill: null };
  };

  if (ops.mode === 'percent') {
    const p = Math.max(1, ops.percent) / 100;
    return simple(srcW * p, srcH * p);
  }

  const tw = Math.max(0, ops.width || 0);
  const th = Math.max(0, ops.height || 0);
  if (!tw && !th) return identity;

  if (ops.mode === 'pixels') {
    if (!ops.keepAspect) return simple(tw || srcW, th || srcH);
    let scale: number;
    if (tw && th) scale = Math.min(tw / srcW, th / srcH);
    else if (tw) scale = tw / srcW;
    else scale = th / srcH;
    if (!ops.allowUpscale) scale = Math.min(scale, 1);
    return simple(srcW * scale, srcH * scale);
  }

  // preset mode: exact target box with a fit strategy
  const W = clampDim(tw || srcW);
  const H = clampDim(th || srcH);
  switch (ops.fit) {
    case 'stretch':
      return simple(W, H);
    case 'contain': {
      let scale = Math.min(W / srcW, H / srcH);
      if (!ops.allowUpscale) scale = Math.min(scale, 1);
      return simple(srcW * scale, srcH * scale);
    }
    case 'pad': {
      let scale = Math.min(W / srcW, H / srcH);
      if (!ops.allowUpscale) scale = Math.min(scale, 1);
      const dw = Math.max(1, Math.round(srcW * scale));
      const dh = Math.max(1, Math.round(srcH * scale));
      return {
        width: W,
        height: H,
        src: full,
        dst: { x: Math.round((W - dw) / 2), y: Math.round((H - dh) / 2), w: dw, h: dh },
        fill: ops.background || '#ffffff',
      };
    }
    case 'cover':
    default: {
      const targetRatio = W / H;
      const srcRatio = srcW / srcH;
      let sw = srcW;
      let sh = srcH;
      if (srcRatio > targetRatio) sw = srcH * targetRatio;
      else sh = srcW / targetRatio;
      return {
        width: W,
        height: H,
        src: { x: (srcW - sw) / 2, y: (srcH - sh) / 2, w: sw, h: sh },
        dst: { x: 0, y: 0, w: W, h: H },
        fill: null,
      };
    }
  }
}

export function isResizeIdentity(plan: ResizePlan, srcW: number, srcH: number): boolean {
  return (
    plan.width === srcW && plan.height === srcH && plan.fill === null &&
    plan.src.x === 0 && plan.src.y === 0 && plan.src.w === srcW && plan.src.h === srcH &&
    plan.dst.x === 0 && plan.dst.y === 0 && plan.dst.w === srcW && plan.dst.h === srcH
  );
}

/**
 * Draw `src` (rect) into `ctx` (rect). Large reductions are done in halving
 * steps to avoid aliasing; intermediate canvases are released right away.
 */
export function drawResampled(
  ctx: Ctx2D,
  src: Drawable,
  s: Rect,
  d: Rect,
  createCanvas: (w: number, h: number) => EngineCanvas,
): void {
  let source: Drawable = src;
  let sr: Rect = { ...s };
  const temps: EngineCanvas[] = [];
  while (sr.w / 2 > d.w * 1.0001 && sr.h / 2 > d.h * 1.0001) {
    const w = Math.max(1, Math.round(sr.w / 2));
    const h = Math.max(1, Math.round(sr.h / 2));
    const c = createCanvas(w, h);
    const cx = c.getContext('2d') as Ctx2D;
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(source as CanvasImageSource, sr.x, sr.y, sr.w, sr.h, 0, 0, w, h);
    if (temps.length) release(temps[temps.length - 1]);
    temps.push(c);
    source = c;
    sr = { x: 0, y: 0, w, h };
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source as CanvasImageSource, sr.x, sr.y, sr.w, sr.h, d.x, d.y, d.w, d.h);
  temps.forEach(release);
}

/** Free a canvas' backing store as early as possible. */
export function release(c: EngineCanvas | null | undefined): void {
  if (!c) return;
  try {
    (c as { width: number }).width = 0;
    (c as { height: number }).height = 0;
  } catch {
    /* some canvases are read-only */
  }
}
