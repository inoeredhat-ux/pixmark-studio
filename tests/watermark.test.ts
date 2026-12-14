import { loadImage } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND, defaultBrandLayers } from '../src/features/brand/brand';
import { createLogoLayer, createTextLayer, defaultTile } from '../src/image-engine/defaults';
import type { Anchor, AssetMap, Ctx2D, Drawable, EngineCanvas } from '../src/image-engine/types';
import {
  hitTestBox,
  layerCenter,
  rotatedSize,
  tilePlacements,
  unit,
} from '../src/image-engine/watermark/layout';
import { renderWatermark } from '../src/image-engine/watermark/render';
import { canvas } from './helpers/nodeEnv';

const W = 1000;
const H = 500; // u = 5px

function px(ctx: Ctx2D, x: number, y: number) {
  return Array.from(ctx.getImageData(x, y, 1, 1).data);
}

function blackCanvas(w = W, h = H) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d') as unknown as Ctx2D;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  return { c, ctx };
}

describe('watermark positioning', () => {
  const box = { w: 100, h: 40 };
  const cases: [Anchor, number, number][] = [
    ['tl', 10 + 50, 10 + 20],
    ['tc', 500, 30],
    ['tr', 1000 - 10 - 50, 30],
    ['cl', 60, 250],
    ['cc', 500, 250],
    ['cr', 940, 250],
    ['bl', 60, 470],
    ['bc', 500, 470],
    ['br', 940, 470],
  ];
  it.each(cases)('anchor %s respects margins (2u = 10px)', (anchor, x, y) => {
    const c = layerCenter({ rotation: 0, position: { anchor, custom: null, marginX: 2, marginY: 2 } }, W, H, box.w, box.h);
    expect(c.x).toBeCloseTo(x, 5);
    expect(c.y).toBeCloseTo(y, 5);
  });

  it('custom (dragged) position overrides the anchor', () => {
    const c = layerCenter({ rotation: 0, position: { anchor: 'tl', custom: { x: 0.25, y: 0.75 }, marginX: 5, marginY: 5 } }, W, H, 100, 40);
    expect(c).toEqual({ x: 250, y: 375 });
  });

  it('rotated layers keep their bounding box inside the margins', () => {
    const rb = rotatedSize(100, 40, 90);
    expect(rb.w).toBeCloseTo(40, 5);
    expect(rb.h).toBeCloseTo(100, 5);
    const c = layerCenter({ rotation: 90, position: { anchor: 'br', custom: null, marginX: 0, marginY: 0 } }, W, H, 100, 40);
    expect(c.x).toBeCloseTo(1000 - 20, 5);
    expect(c.y).toBeCloseTo(500 - 50, 5);
  });

  it('relative units scale with the shorter side', () => {
    expect(unit(1000, 500)).toBe(5);
    expect(unit(500, 4000)).toBe(5);
  });

  it('hit-testing handles rotation', () => {
    expect(hitTestBox({ x: 145, y: 100 }, { x: 100, y: 100 }, 100, 20, 0)).toBe(true);
    expect(hitTestBox({ x: 145, y: 100 }, { x: 100, y: 100 }, 100, 20, 90)).toBe(false);
    expect(hitTestBox({ x: 100, y: 145 }, { x: 100, y: 100 }, 100, 20, 90)).toBe(true);
  });
});

describe('repeating watermark', () => {
  it('grid pattern covers the whole image including corners', () => {
    const p = tilePlacements({ ...defaultTile(), enabled: true, pattern: 'grid', gapX: 4, gapY: 4 }, 0, W, H, 80, 30, { x: 500, y: 250 });
    expect(p.length).toBeGreaterThan(20);
    const near = (x: number, y: number) => p.some((q) => Math.abs(q.x - x) < 100 && Math.abs(q.y - y) < 50);
    expect(near(0, 0)).toBe(true);
    expect(near(W, 0)).toBe(true);
    expect(near(0, H)).toBe(true);
    expect(near(W, H)).toBe(true);
  });

  it('horizontal pattern is a single row, vertical a single column', () => {
    const origin = { x: 500, y: 100 };
    const h = tilePlacements({ ...defaultTile(), enabled: true, pattern: 'horizontal' }, 0, W, H, 80, 30, origin);
    expect(new Set(h.map((q) => Math.round(q.y)))).toEqual(new Set([100]));
    expect(h.length).toBeGreaterThan(5);
    const v = tilePlacements({ ...defaultTile(), enabled: true, pattern: 'vertical' }, 0, W, H, 80, 30, origin);
    expect(new Set(v.map((q) => Math.round(q.x)))).toEqual(new Set([500]));
  });

  it('diagonal pattern rotates items with the pattern angle', () => {
    const d = tilePlacements({ ...defaultTile(), enabled: true, pattern: 'diagonal', angle: -30 }, 0, W, H, 80, 30, { x: 500, y: 250 });
    expect(d.every((q) => q.rotation === -30)).toBe(true);
  });

  it('higher density produces more instances', () => {
    const base = { ...defaultTile(), enabled: true, pattern: 'grid' as const, gapX: 10, gapY: 10 };
    const a = tilePlacements({ ...base, density: 1 }, 0, W, H, 60, 20, { x: 500, y: 250 });
    const b = tilePlacements({ ...base, density: 3 }, 0, W, H, 60, 20, { x: 500, y: 250 });
    expect(b.length).toBeGreaterThan(a.length);
  });

  it('pathological settings are capped', () => {
    const p = tilePlacements({ ...defaultTile(), enabled: true, pattern: 'grid', gapX: 0, gapY: 0, density: 4 }, 0, 8000, 8000, 1, 1, { x: 0, y: 0 });
    expect(p.length).toBeLessThanOrEqual(3000);
  });
});

describe('text watermark rendering', () => {
  it('draws opaque white text at the anchored position only', () => {
    const { ctx } = blackCanvas();
    const layer = createTextLayer({
      text: '█████',
      fontSize: 10,
      opacity: 100,
      shadow: { enabled: false, color: '#000', blur: 0, offsetX: 0, offsetY: 0 },
      position: { anchor: 'tl', custom: null, marginX: 0, marginY: 0 },
    });
    const hits = renderWatermark(ctx, W, H, [layer], new Map());
    expect(hits).toHaveLength(1);
    const h = hits[0];
    const center = px(ctx, Math.round(h.x), Math.round(h.y));
    expect(center[0]).toBeGreaterThan(200);
    expect(px(ctx, 900, 400)).toEqual([0, 0, 0, 255]);
  });

  it('opacity blends proportionally (50% white over black ≈ 128)', () => {
    const { ctx } = blackCanvas();
    const layer = createTextLayer({
      text: ' ',
      fontSize: 10,
      opacity: 50,
      shadow: { enabled: false, color: '#000', blur: 0, offsetX: 0, offsetY: 0 },
      background: { enabled: true, color: '#ffffff', opacity: 100, padding: 1, radius: 0 },
      position: { anchor: 'cc', custom: null, marginX: 0, marginY: 0 },
    });
    renderWatermark(ctx, W, H, [layer], new Map());
    const [r, g, b] = px(ctx, 500, 250);
    for (const v of [r, g, b]) expect(Math.abs(v - 128)).toBeLessThanOrEqual(2);
  });

  it('background opacity multiplies with layer opacity', () => {
    const { ctx } = blackCanvas();
    const layer = createTextLayer({
      text: ' ',
      opacity: 50,
      shadow: { enabled: false, color: '#000', blur: 0, offsetX: 0, offsetY: 0 },
      background: { enabled: true, color: '#ffffff', opacity: 50, padding: 1, radius: 0 },
      position: { anchor: 'cc', custom: null, marginX: 0, marginY: 0 },
    });
    renderWatermark(ctx, W, H, [layer], new Map());
    expect(Math.abs(px(ctx, 500, 250)[0] - 64)).toBeLessThanOrEqual(2);
  });

  it('multiline text grows the box height', () => {
    const { ctx } = blackCanvas();
    const one = renderWatermark(ctx, W, H, [createTextLayer({ text: 'A' })], new Map())[0];
    const two = renderWatermark(ctx, W, H, [createTextLayer({ text: 'A\nB' })], new Map())[0];
    expect(two.h).toBeCloseTo(one.h * 2, 5);
  });

  it('letter spacing widens the text', () => {
    const { ctx } = blackCanvas();
    const a = renderWatermark(ctx, W, H, [createTextLayer({ text: 'HELLO', letterSpacing: 0 })], new Map())[0];
    const b = renderWatermark(ctx, W, H, [createTextLayer({ text: 'HELLO', letterSpacing: 0.5 })], new Map())[0];
    expect(b.w).toBeGreaterThan(a.w + 4 * 0.5 * 25 * 0.9);
  });

  it('hidden layers are not drawn', () => {
    const { ctx } = blackCanvas();
    const hits = renderWatermark(ctx, W, H, [createTextLayer({ visible: false })], new Map());
    expect(hits).toHaveLength(0);
  });

  it('tiled text covers all four corners', () => {
    const { ctx } = blackCanvas();
    const layer = createTextLayer({
      text: ' ',
      opacity: 100,
      shadow: { enabled: false, color: '#000', blur: 0, offsetX: 0, offsetY: 0 },
      background: { enabled: true, color: '#ffffff', opacity: 100, padding: 0.5, radius: 0 },
      tile: { ...defaultTile(), enabled: true, pattern: 'grid', gapX: 0, gapY: 0 },
    });
    renderWatermark(ctx, W, H, [layer], new Map());
    for (const [x, y] of [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3]]) {
      expect(px(ctx, x, y)[0]).toBe(255);
    }
  });
});

describe('logo watermark rendering', () => {
  function makeLogo(): Drawable {
    const c = canvas(200, 100);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 100, 100); // left half red, right half transparent
    return c as unknown as Drawable;
  }

  it('keeps aspect ratio, honours transparency and size in u', () => {
    const { ctx } = blackCanvas();
    const logo = createLogoLayer('logo1', { size: 40, opacity: 100, position: { anchor: 'tl', custom: null, marginX: 0, marginY: 0 } });
    const assets: AssetMap = new Map([['logo1', makeLogo()]]);
    const [hit] = renderWatermark(ctx, W, H, [logo], assets);
    expect(hit.w).toBeCloseTo(200, 5); // 40u × 5px
    expect(hit.h).toBeCloseTo(100, 5); // aspect 2:1 kept
    const left = px(ctx, 50, 50);
    expect(left[0]).toBeGreaterThan(240);
    expect(left[1]).toBeLessThan(15);
    expect(px(ctx, 150, 50)).toEqual([0, 0, 0, 255]); // transparent part shows the photo
  });

  it('applies logo opacity', () => {
    const { ctx } = blackCanvas();
    const logo = createLogoLayer('logo1', { size: 40, opacity: 25, position: { anchor: 'tl', custom: null, marginX: 0, marginY: 0 } });
    renderWatermark(ctx, W, H, [logo], new Map([['logo1', makeLogo()]]));
    expect(Math.abs(px(ctx, 50, 50)[0] - 64)).toBeLessThanOrEqual(2);
  });

  it('skips logo layers whose asset is missing', () => {
    const { ctx } = blackCanvas();
    expect(renderWatermark(ctx, W, H, [createLogoLayer('missing')], new Map())).toHaveLength(0);
  });

  it('supports multiple layers', () => {
    const { ctx } = blackCanvas();
    const hits = renderWatermark(
      ctx,
      W,
      H,
      [createTextLayer(), createLogoLayer('logo1'), createTextLayer({ text: 'Second', position: { anchor: 'tl', custom: null, marginX: 2, marginY: 2 } })],
      new Map([['logo1', makeLogo()]]),
    );
    expect(hits).toHaveLength(3);
  });

  const opts = { createCanvas: (w: number, h: number) => canvas(w, h) as unknown as EngineCanvas };
  const tl = { anchor: 'tl' as const, custom: null, marginX: 0, marginY: 0 };

  it('recolours a logo with tint, keeping its transparency', () => {
    const { ctx } = blackCanvas();
    const logo = createLogoLayer('logo1', { size: 40, opacity: 100, position: tl, tint: { enabled: true, color: '#0000ff' } });
    renderWatermark(ctx, W, H, [logo], new Map([['logo1', makeLogo()]]), opts);
    const p = px(ctx, 50, 50);
    expect(p[0]).toBeLessThan(15);
    expect(p[2]).toBeGreaterThan(240);
    expect(px(ctx, 150, 50)).toEqual([0, 0, 0, 255]);
  });

  it('draws a logo shadow scaled to the logo height', () => {
    const c = canvas(W, H);
    const ctx = c.getContext('2d') as unknown as Ctx2D;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    const shadow = { enabled: true, color: 'rgba(0,0,0,1)', blur: 0, offsetX: 0, offsetY: 0.1 };
    // Logo 200×100 at the top-left: the shadow falls 10px (0.1 × 100px) below it.
    renderWatermark(ctx, W, H, [createLogoLayer('logo1', { size: 40, opacity: 100, position: tl, shadow })], new Map([['logo1', makeLogo()]]), opts);
    expect(px(ctx, 50, 105)[0]).toBeLessThan(30);
    expect(px(ctx, 50, 115)).toEqual([255, 255, 255, 255]);
  });
});

describe('bundled brand logos', () => {
  const file = (name: string) => readFileSync(join(__dirname, '..', 'src', 'assets', 'brand', name));
  const opts = { createCanvas: (w: number, h: number) => canvas(w, h) as unknown as EngineCanvas };

  it.each([BRAND.inilah, BRAND.rimba])('$name logo is a trimmed transparent PNG', async (b) => {
    const img = await loadImage(file(b.file));
    const c = canvas(img.width, img.height);
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, img.width, img.height).data;
    expect(d[3]).toBe(0); // transparent corner
    let opaque = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 200) opaque++;
    expect(opaque / (img.width * img.height)).toBeGreaterThan(0.15); // logo fills the trimmed box
  });

  it('default watermark: Inilah.com logo bottom-right, readable on a white photo', async () => {
    const img = await loadImage(file(BRAND.inilah.file));
    const c = canvas(W, H);
    const ctx = c.getContext('2d') as unknown as Ctx2D;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    const [layer] = defaultBrandLayers();
    const [hit] = renderWatermark(ctx, W, H, [layer], new Map([[BRAND.inilah.id, img as unknown as Drawable]]), opts);
    // Bottom-right with a 3u margin, 24u wide.
    expect(hit.x + hit.w / 2).toBeCloseTo(W - 3 * 5, 0);
    expect(hit.y + hit.h / 2).toBeCloseTo(H - 3 * 5, 0);
    expect(hit.w).toBeCloseTo(24 * 5, 5);
    // The white logo stays readable on white thanks to its shadow: a clear share
    // of the logo box is visibly darkened (outlining the letters).
    const d = ctx.getImageData(Math.round(hit.x - hit.w / 2), Math.round(hit.y - hit.h / 2), Math.round(hit.w), Math.round(hit.h)).data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 200) dark++;
    expect(dark / (d.length / 4)).toBeGreaterThan(0.04);
    // Without the shadow the logo would be invisible (white on white).
    const c2 = canvas(W, H);
    const ctx2 = c2.getContext('2d') as unknown as Ctx2D;
    ctx2.fillStyle = '#ffffff';
    ctx2.fillRect(0, 0, W, H);
    renderWatermark(ctx2, W, H, [{ ...layer, shadow: { ...layer.shadow!, enabled: false } }], new Map([[BRAND.inilah.id, img as unknown as Drawable]]), opts);
    const d2 = ctx2.getImageData(0, 0, W, H).data;
    let dark2 = 0;
    for (let i = 0; i < d2.length; i += 4) if (d2[i] < 200) dark2++;
    expect(dark2).toBe(0);
  });
});
