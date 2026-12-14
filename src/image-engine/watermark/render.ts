import { withAlpha } from '../color';
import type { AssetMap, Ctx2D, Drawable, EngineCanvas, TextLayer, WatermarkLayer } from '../types';
import {
  fontString,
  layerCenter,
  logoSize,
  measureTextLayer,
  tilePlacements,
  unit,
  type Placement,
  type TextBox,
} from './layout';

export interface LayerHit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  tiled: boolean;
}

export interface RenderOptions {
  /** Canvas factory, used to pre-scale large logos for better downsampling quality. */
  createCanvas?: (w: number, h: number) => EngineCanvas;
}

function roundRectPath(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function drawLine(ctx: Ctx2D, text: string, x: number, y: number, spacing: number, mode: 'fill' | 'stroke') {
  if (spacing === 0) {
    if (mode === 'fill') ctx.fillText(text, x, y);
    else ctx.strokeText(text, x, y);
    return;
  }
  let cx = x;
  for (const ch of Array.from(text)) {
    if (mode === 'fill') ctx.fillText(ch, cx, y);
    else ctx.strokeText(ch, cx, y);
    cx += ctx.measureText(ch).width + spacing;
  }
}

function setShadow(ctx: Ctx2D, layer: TextLayer, fontPx: number, on: boolean) {
  if (on && layer.shadow.enabled) {
    ctx.shadowColor = layer.shadow.color;
    ctx.shadowBlur = Math.max(0, layer.shadow.blur * fontPx);
    ctx.shadowOffsetX = layer.shadow.offsetX * fontPx;
    ctx.shadowOffsetY = layer.shadow.offsetY * fontPx;
  } else {
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  }
}

/** Draw one text instance centered at the current origin (already translated/rotated). */
function drawTextInstance(ctx: Ctx2D, layer: TextLayer, m: TextBox) {
  const x0 = -m.w / 2;
  const y0 = -m.h / 2;
  if (layer.background.enabled && layer.background.opacity > 0) {
    ctx.fillStyle = withAlpha(layer.background.color, layer.background.opacity / 100);
    roundRectPath(ctx, x0, y0, m.w, m.h, layer.background.radius * m.fontPx);
    ctx.fill();
  }
  ctx.font = fontString(layer, m.fontPx);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const outline = layer.outline.enabled && layer.outline.width > 0;
  m.lines.forEach((line, i) => {
    const lw = m.lineWidths[i];
    const offset = layer.align === 'left' ? 0 : layer.align === 'right' ? m.contentW - lw : (m.contentW - lw) / 2;
    const lx = x0 + m.pad + offset;
    const ly = y0 + m.pad + (i + 0.5) * m.lineH;
    if (outline) {
      setShadow(ctx, layer, m.fontPx, true);
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = layer.outline.width * m.fontPx * 2;
      ctx.strokeStyle = layer.outline.color;
      drawLine(ctx, line, lx, ly, m.spacing, 'stroke');
      setShadow(ctx, layer, m.fontPx, false);
    } else {
      setShadow(ctx, layer, m.fontPx, true);
    }
    ctx.fillStyle = layer.color;
    drawLine(ctx, line, lx, ly, m.spacing, 'fill');
    setShadow(ctx, layer, m.fontPx, false);
  });
}

/** Downscale a large logo in halving steps so it stays sharp at small sizes. */
function prepareLogo(asset: Drawable, w: number, createCanvas?: RenderOptions['createCanvas']): Drawable {
  if (!createCanvas || asset.width <= w * 2) return asset;
  let src: Drawable = asset;
  let cw = asset.width;
  let ch = asset.height;
  while (cw / 2 >= w) {
    cw = Math.max(1, Math.round(cw / 2));
    ch = Math.max(1, Math.round(ch / 2));
    const c = createCanvas(cw, ch);
    const cx = c.getContext('2d') as Ctx2D;
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(src as CanvasImageSource, 0, 0, cw, ch);
    src = c;
  }
  return src;
}

/** Recolour a logo: every pixel takes `color`, alpha is kept (white logos on bright photos). */
function tintLogo(src: Drawable, color: string, createCanvas?: RenderOptions['createCanvas']): Drawable {
  if (!createCanvas) return src;
  const c = createCanvas(src.width, src.height);
  const cx = c.getContext('2d') as Ctx2D;
  cx.drawImage(src as CanvasImageSource, 0, 0);
  cx.globalCompositeOperation = 'source-in';
  cx.fillStyle = color;
  cx.fillRect(0, 0, src.width, src.height);
  return c;
}

/**
 * Prepared (downscaled, optionally tinted) logos, per source bitmap. The
 * interactive preview re-renders every frame while dragging, so preparing a
 * logo once per size/colour keeps it smooth.
 */
const logoCache = new WeakMap<object, Map<string, Drawable>>();
const LOGO_CACHE_PER_ASSET = 6;

function cachedLogo(asset: Drawable, w: number, tint: string | null, createCanvas?: RenderOptions['createCanvas']): Drawable {
  if (!createCanvas) return asset;
  const key = `${Math.round(w)}|${tint ?? ''}`;
  let m = logoCache.get(asset as object);
  if (!m) logoCache.set(asset as object, (m = new Map()));
  const hit = m.get(key);
  if (hit) return hit;
  let src = prepareLogo(asset, w, createCanvas);
  if (tint) src = tintLogo(src, tint, createCanvas);
  if (m.size >= LOGO_CACHE_PER_ASSET) m.delete(m.keys().next().value as string);
  m.set(key, src);
  return src;
}

function eachPlacement(
  layer: WatermarkLayer,
  imgW: number,
  imgH: number,
  w: number,
  h: number,
): { center: { x: number; y: number }; placements: Placement[] } {
  const center = layerCenter(layer, imgW, imgH, w, h);
  if (layer.tile.enabled) {
    return { center, placements: tilePlacements(layer.tile, layer.rotation, imgW, imgH, w, h, center) };
  }
  return { center, placements: [{ x: center.x, y: center.y, rotation: layer.rotation }] };
}

/**
 * Render all visible watermark layers onto `ctx` for an image of imgW×imgH.
 * Returns hit-test boxes (one per layer) for interactive editors.
 */
export function renderWatermark(
  ctx: Ctx2D,
  imgW: number,
  imgH: number,
  layers: WatermarkLayer[],
  assets: AssetMap,
  options: RenderOptions = {},
): LayerHit[] {
  const hits: LayerHit[] = [];
  const u = unit(imgW, imgH);
  for (const layer of layers) {
    if (!layer.visible) continue;
    let w: number;
    let h: number;
    let draw: () => void;
    if (layer.type === 'text') {
      const m = measureTextLayer(ctx, layer, u);
      w = m.w;
      h = m.h;
      draw = () => drawTextInstance(ctx, layer, m);
    } else {
      const asset = assets.get(layer.assetId);
      if (!asset) continue;
      const s = logoSize(asset.width, asset.height, layer.size, u);
      w = s.w;
      h = s.h;
      const src = cachedLogo(asset, w, layer.tint?.enabled ? layer.tint.color : null, options.createCanvas);
      const shadow = layer.shadow?.enabled ? layer.shadow : null;
      const logoH = h;
      draw = () => {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        if (shadow) {
          ctx.shadowColor = shadow.color;
          ctx.shadowBlur = shadow.blur * logoH;
          ctx.shadowOffsetX = shadow.offsetX * logoH;
          ctx.shadowOffsetY = shadow.offsetY * logoH;
        }
        ctx.drawImage(src as CanvasImageSource, -w / 2, -h / 2, w, h);
        if (shadow) {
          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
        }
      };
    }
    const { center, placements } = eachPlacement(layer, imgW, imgH, w, h);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity / 100));
    for (const p of placements) {
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.rotation) ctx.rotate((p.rotation * Math.PI) / 180);
      draw();
      ctx.restore();
    }
    ctx.restore();
    hits.push({ id: layer.id, x: center.x, y: center.y, w, h, rotation: layer.rotation, tiled: layer.tile.enabled });
  }
  return hits;
}

/** Draw selection outlines for the editor (never part of the exported image). */
export function drawSelection(ctx: Ctx2D, hit: LayerHit, scale: number, color = '#2f6bff') {
  ctx.save();
  ctx.translate(hit.x, hit.y);
  ctx.rotate((hit.rotation * Math.PI) / 180);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, 1.5 * scale);
  ctx.setLineDash([6 * scale, 4 * scale]);
  ctx.strokeRect(-hit.w / 2 - 3 * scale, -hit.h / 2 - 3 * scale, hit.w + 6 * scale, hit.h + 6 * scale);
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  const r = 4 * scale;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
