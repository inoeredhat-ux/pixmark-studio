import type { Anchor, AssetMap, Ctx2D, Point, TextLayer, TileSettings, WatermarkLayer } from '../types';

/** One relative unit: 1% of the image's shorter side. */
export function unit(width: number, height: number): number {
  return Math.min(width, height) / 100;
}

export function fontString(layer: TextLayer, px: number): string {
  return `${layer.italic ? 'italic ' : ''}${layer.fontWeight} ${px.toFixed(2)}px ${layer.fontFamily}`;
}

export interface TextBox {
  lines: string[];
  lineWidths: number[];
  fontPx: number;
  lineH: number;
  spacing: number;
  pad: number;
  contentW: number;
  contentH: number;
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

export function measureLine(ctx: Ctx2D, text: string, spacing: number): number {
  if (!text) return 0;
  if (spacing === 0) return ctx.measureText(text).width;
  const chars = Array.from(text);
  let w = 0;
  for (const ch of chars) w += ctx.measureText(ch).width;
  return w + spacing * (chars.length - 1);
}

export function measureTextLayer(ctx: Ctx2D, layer: TextLayer, u: number): TextBox {
  const fontPx = Math.max(1, layer.fontSize * u);
  ctx.font = fontString(layer, fontPx);
  const spacing = layer.letterSpacing * fontPx;
  const lines = (layer.text.length ? layer.text : ' ').split(/\r?\n/);
  const lineWidths = lines.map((l) => measureLine(ctx, l, spacing));
  const lineH = fontPx * Math.max(0.5, layer.lineHeight);
  const contentW = Math.max(1, ...lineWidths);
  const contentH = lineH * lines.length;
  const pad = layer.background.enabled ? Math.max(0, layer.background.padding) * fontPx : 0;
  return { lines, lineWidths, fontPx, lineH, spacing, pad, contentW, contentH, w: contentW + pad * 2, h: contentH + pad * 2 };
}

export function logoSize(assetW: number, assetH: number, sizeU: number, u: number): Size {
  const w = Math.max(1, sizeU * u);
  const ratio = assetW > 0 ? assetH / assetW : 1;
  return { w, h: Math.max(1, w * ratio) };
}

/** Unrotated size of a single layer instance. */
export function layerSize(ctx: Ctx2D, layer: WatermarkLayer, imgW: number, imgH: number, assets: AssetMap): Size {
  const u = unit(imgW, imgH);
  if (layer.type === 'text') {
    const m = measureTextLayer(ctx, layer, u);
    return { w: m.w, h: m.h };
  }
  const asset = assets.get(layer.assetId);
  return logoSize(asset?.width ?? 1, asset?.height ?? 1, layer.size, u);
}

/** Axis-aligned bounding box of a w×h rectangle rotated by `deg`. */
export function rotatedSize(w: number, h: number, deg: number): Size {
  const r = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  return { w: w * c + h * s, h: w * s + h * c };
}

export function anchorParts(anchor: Anchor): { row: 't' | 'c' | 'b'; col: 'l' | 'c' | 'r' } {
  return { row: anchor[0] as 't' | 'c' | 'b', col: anchor[1] as 'l' | 'c' | 'r' };
}

/**
 * Center point of a layer in image pixels. Anchored layers keep their rotated
 * bounding box inside the image, offset by the margins.
 */
export function layerCenter(
  layer: Pick<WatermarkLayer, 'position' | 'rotation'>,
  imgW: number,
  imgH: number,
  boxW: number,
  boxH: number,
): Point {
  const pos = layer.position;
  if (pos.custom) return { x: pos.custom.x * imgW, y: pos.custom.y * imgH };
  const u = unit(imgW, imgH);
  const rb = rotatedSize(boxW, boxH, layer.rotation);
  const mx = pos.marginX * u;
  const my = pos.marginY * u;
  const { row, col } = anchorParts(pos.anchor);
  const x = col === 'l' ? mx + rb.w / 2 : col === 'r' ? imgW - mx - rb.w / 2 : imgW / 2;
  const y = row === 't' ? my + rb.h / 2 : row === 'b' ? imgH - my - rb.h / 2 : imgH / 2;
  return { x, y };
}

export interface Placement {
  x: number;
  y: number;
  /** Rotation of the instance, degrees. */
  rotation: number;
}

export const MAX_TILES = 3000;

/**
 * Positions of every repeated instance for a tiled layer. The pattern is
 * anchored at `origin` (the layer center) so dragging the layer shifts the
 * whole pattern. Instances that cannot touch the image are culled.
 */
export function tilePlacements(
  tile: TileSettings,
  layerRotation: number,
  imgW: number,
  imgH: number,
  boxW: number,
  boxH: number,
  origin: Point,
): Placement[] {
  const u = unit(imgW, imgH);
  const density = Math.min(4, Math.max(0.25, tile.density || 1));
  const gapX = Math.max(0, tile.gapX) * u / density;
  const gapY = Math.max(0, tile.gapY) * u / density;

  let frameDeg = 0;
  let itemDeg = layerRotation;
  let stagger = false;
  let stepX: number;
  let stepY: number;

  if (tile.pattern === 'diagonal') {
    frameDeg = tile.angle;
    itemDeg = tile.angle + layerRotation;
    stagger = true;
    const rb = rotatedSize(boxW, boxH, layerRotation);
    stepX = rb.w + gapX;
    stepY = rb.h + gapY;
  } else {
    const rb = rotatedSize(boxW, boxH, layerRotation);
    stepX = rb.w + gapX;
    stepY = rb.h + gapY;
  }
  stepX = Math.max(stepX, 1);
  stepY = Math.max(stepY, 1);

  const radius = Math.hypot(boxW, boxH) / 2;
  const corners = [
    [0, 0],
    [imgW, 0],
    [0, imgH],
    [imgW, imgH],
  ];
  const reach = Math.max(...corners.map(([cx, cy]) => Math.hypot(cx - origin.x, cy - origin.y))) + radius + Math.max(stepX, stepY);

  let nx = tile.pattern === 'vertical' ? 0 : Math.ceil(reach / stepX);
  let ny = tile.pattern === 'horizontal' ? 0 : Math.ceil(reach / stepY);
  // Guard against pathological configurations (tiny items, zero gaps).
  const total = (2 * nx + 1) * (2 * ny + 1);
  if (total > MAX_TILES * 4) {
    const k = Math.sqrt(total / (MAX_TILES * 4));
    stepX *= k;
    stepY *= k;
    nx = tile.pattern === 'vertical' ? 0 : Math.ceil(reach / stepX);
    ny = tile.pattern === 'horizontal' ? 0 : Math.ceil(reach / stepY);
  }

  const rad = (frameDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const out: Placement[] = [];
  for (let j = -ny; j <= ny; j++) {
    const shift = stagger && j % 2 !== 0 ? stepX / 2 : 0;
    for (let i = -nx; i <= nx; i++) {
      const fx = i * stepX + shift;
      const fy = j * stepY;
      const x = origin.x + fx * cos - fy * sin;
      const y = origin.y + fx * sin + fy * cos;
      if (x < -radius || y < -radius || x > imgW + radius || y > imgH + radius) continue;
      out.push({ x, y, rotation: itemDeg });
      if (out.length >= MAX_TILES) return out;
    }
  }
  return out;
}

/** True if point p lies inside a w×h box centered at c rotated by deg. */
export function hitTestBox(p: Point, c: Point, w: number, h: number, deg: number, slop = 0): boolean {
  const r = (-deg * Math.PI) / 180;
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  const lx = dx * Math.cos(r) - dy * Math.sin(r);
  const ly = dx * Math.sin(r) + dy * Math.cos(r);
  return Math.abs(lx) <= w / 2 + slop && Math.abs(ly) <= h / 2 + slop;
}
