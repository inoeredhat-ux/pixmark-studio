import { describe, expect, it } from 'vitest';
import { defaultEditOps, defaultOutput, defaultResize, createTextLayer, createLogoLayer } from '../src/image-engine/defaults';
import { withExifOrientation, readExifOrientation } from '../src/image-engine/exif';
import { planResize } from '../src/image-engine/resize/resize';
import { processImage } from '../src/image-engine/pipeline';
import { sniffBlob } from '../src/image-engine/conversion/format';
import type { OutputOptions, Pipeline } from '../src/image-engine/types';
import { createNodeEnv, makeImage, makePhoto, readPixels, canvas } from './helpers/nodeEnv';

const env = createNodeEnv();
const out = (o: Partial<OutputOptions> = {}): OutputOptions => ({ ...defaultOutput(), ...o });

/** Left half red, right half blue, 200×100. */
const redBlue = () =>
  makeImage(200, 100, (ctx) => {
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 100, 100);
    ctx.fillStyle = '#0000ff';
    ctx.fillRect(100, 0, 100, 100);
  });

/** Transparent PNG: left half opaque green, right half fully transparent. */
const transparentPng = () =>
  makeImage(100, 50, (ctx) => {
    ctx.clearRect(0, 0, 100, 50);
    ctx.fillStyle = '#00ff00';
    ctx.fillRect(0, 0, 50, 50);
  });

describe('resize', () => {
  it('plans pixel resize keeping aspect ratio', () => {
    expect(planResize(4000, 3000, { ...defaultResize(), mode: 'pixels', width: 1000, height: 0 })).toMatchObject({ width: 1000, height: 750 });
    expect(planResize(4000, 3000, { ...defaultResize(), mode: 'pixels', width: 1000, height: 1000 })).toMatchObject({ width: 1000, height: 750 });
    expect(planResize(4000, 3000, { ...defaultResize(), mode: 'pixels', width: 0, height: 600 })).toMatchObject({ width: 800, height: 600 });
  });

  it('stretches when aspect is not kept', () => {
    expect(planResize(4000, 3000, { ...defaultResize(), mode: 'pixels', width: 500, height: 500, keepAspect: false })).toMatchObject({ width: 500, height: 500 });
  });

  it('does not upscale unless allowed', () => {
    expect(planResize(800, 600, { ...defaultResize(), mode: 'pixels', width: 1600 })).toMatchObject({ width: 800, height: 600 });
    expect(planResize(800, 600, { ...defaultResize(), mode: 'pixels', width: 1600, allowUpscale: true })).toMatchObject({ width: 1600, height: 1200 });
  });

  it('resizes by percentage', () => {
    expect(planResize(4000, 3000, { ...defaultResize(), mode: 'percent', percent: 25 })).toMatchObject({ width: 1000, height: 750 });
  });

  it('social presets: cover crops to the exact box, pad letterboxes, contain fits', () => {
    const cover = planResize(4000, 3000, { ...defaultResize(), mode: 'preset', width: 1080, height: 1080, fit: 'cover' });
    expect(cover).toMatchObject({ width: 1080, height: 1080 });
    expect(cover.src.w).toBeCloseTo(3000, 5);
    expect(cover.src.x).toBeCloseTo(500, 5);
    const pad = planResize(4000, 3000, { ...defaultResize(), mode: 'preset', width: 1080, height: 1920, fit: 'pad' });
    expect(pad).toMatchObject({ width: 1080, height: 1920, fill: '#ffffff' });
    expect(pad.dst.w).toBe(1080);
    expect(pad.dst.h).toBe(810);
    const contain = planResize(4000, 3000, { ...defaultResize(), mode: 'preset', width: 1280, height: 720, fit: 'contain' });
    expect(contain).toMatchObject({ width: 960, height: 720 });
  });

  it('produces an image with the planned dimensions', async () => {
    const photo = await makePhoto(800, 600);
    const r = await processImage(env, photo, { resize: { ...defaultResize(), mode: 'preset', width: 1080, height: 1350, fit: 'cover', allowUpscale: true }, output: out({ format: 'jpeg' }) });
    const px = await readPixels(r.blob);
    expect([px.width, px.height]).toEqual([1080, 1350]);
    expect([r.width, r.height]).toEqual([1080, 1350]);
  });

  it('downscales large reductions with good quality (no crash, exact size)', async () => {
    const photo = await makePhoto(2400, 1600);
    const r = await processImage(env, photo, { resize: { ...defaultResize(), mode: 'pixels', width: 150 }, output: out({ format: 'png' }) });
    expect([r.width, r.height]).toEqual([150, 100]);
  });
});

describe('compression', () => {
  it('lower quality gives smaller JPEG files', async () => {
    const photo = await makePhoto(800, 600, 'png');
    const hi = await processImage(env, photo, { output: out({ format: 'jpeg', quality: 95, passthroughIfUnchanged: false }) });
    const lo = await processImage(env, photo, { output: out({ format: 'jpeg', quality: 40, passthroughIfUnchanged: false }) });
    expect(lo.outputSize).toBeLessThan(hi.outputSize);
    expect(lo.outputSize).toBe(lo.blob.size);
    expect(lo.originalSize).toBe(photo.size);
  });

  it('target size is verified after encoding', async () => {
    const photo = await makePhoto(800, 600, 'png');
    const big = await processImage(env, photo, { output: out({ format: 'jpeg', quality: 95, passthroughIfUnchanged: false }) });
    const targetKB = Math.floor(big.outputSize / 1024 / 2);
    const r = await processImage(env, photo, { output: out({ format: 'jpeg', quality: 95, targetSizeKB: targetKB, passthroughIfUnchanged: false }) });
    expect(r.targetMet).toBe(true);
    expect(r.blob.size).toBeLessThanOrEqual(targetKB * 1024);
    expect(r.qualityUsed).toBeLessThan(95);
  });

  it('reports an unreachable target honestly', async () => {
    const photo = await makePhoto(800, 600, 'png');
    const r = await processImage(env, photo, { output: out({ format: 'jpeg', quality: 90, targetSizeKB: 1, passthroughIfUnchanged: false }) });
    expect(r.targetMet).toBe(false);
    expect(r.blob.size).toBeGreaterThan(1024);
    expect(r.warnings.join(' ')).toMatch(/could not be reached/);
  });

  it('PNG compression reduces colour depth and shrinks the file', async () => {
    const photo = await makePhoto(600, 400, 'png');
    const lossless = await processImage(env, photo, { output: out({ format: 'png', quality: 100, passthroughIfUnchanged: false }) });
    const reduced = await processImage(env, photo, { output: out({ format: 'png', quality: 30, passthroughIfUnchanged: false }) });
    expect(reduced.outputSize).toBeLessThan(lossless.outputSize);
    expect(await sniffBlob(reduced.blob)).toBe('png');
  });

  it('keepSmaller keeps the original when re-encoding would grow it', async () => {
    const photo = await makePhoto(600, 400, 'jpeg');
    const r = await processImage(env, photo, { output: out({ format: 'jpeg', quality: 100, keepSmaller: true, passthroughIfUnchanged: false }) });
    expect(r.passthrough).toBe(true);
    expect(r.blob).toBe(photo);
  });

  it('compressor defaults never grow a flat PNG or turn it into a JPG', async () => {
    // Flat graphic: compresses extremely well as PNG, badly as JPEG.
    const flat = await makeImage(1600, 1000, (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 1600, 1000);
      for (let k = 0; k < 300; k++) {
        ctx.fillStyle = `hsl(${k * 11},70%,50%)`;
        ctx.fillRect((k * 53) % 1600, (k * 31) % 1000, 60, 60);
      }
    });
    // Same output options as the Compressor tool's defaults (src/stores/toolStores.ts).
    const r = await processImage(env, flat, { output: out({ format: 'original', quality: 75, keepSmaller: true, passthroughIfUnchanged: false }) });
    expect(r.format).toBe('png');
    expect(await sniffBlob(r.blob)).toBe('png');
    expect(r.outputSize).toBeLessThanOrEqual(flat.size);
  });
});

describe('format conversion & transparency', () => {
  it.each([
    ['jpeg', 'png'],
    ['png', 'jpeg'],
    ['jpeg', 'webp'],
    ['png', 'webp'],
    ['webp', 'jpeg'],
    ['webp', 'png'],
  ] as const)('%s → %s', async (from, to) => {
    const src = await makeImage(120, 80, (ctx) => {
      ctx.fillStyle = '#336699';
      ctx.fillRect(0, 0, 120, 80);
    }, from);
    const r = await processImage(env, src, { output: out({ format: to }) });
    expect(await sniffBlob(r.blob)).toBe(to);
    expect(r.format).toBe(to);
    expect(r.inputFormat).toBe(from);
    expect([r.width, r.height]).toEqual([120, 80]);
  });

  it('PNG → PNG with a watermark preserves transparency', async () => {
    const r = await processImage(env, await transparentPng(), { watermark: [createTextLayer({ text: 'x', fontSize: 5 })], output: out({ format: 'png' }) });
    const px = await readPixels(r.blob);
    expect(r.hadAlpha).toBe(true);
    expect(px.at(10, 10)[3]).toBe(255);
    expect(px.at(95, 5)[3]).toBe(0);
  });

  it('PNG → WebP preserves transparency', async () => {
    const r = await processImage(env, await transparentPng(), { output: out({ format: 'webp', quality: 90 }) });
    const px = await readPixels(r.blob);
    expect(px.at(95, 5)[3]).toBe(0);
    expect(r.warnings.join(' ')).toMatch(/preserved/);
  });

  it('PNG → JPEG flattens transparency onto the background and warns', async () => {
    const r = await processImage(env, await transparentPng(), { output: out({ format: 'jpeg', background: '#ffffff' }) });
    const px = await readPixels(r.blob);
    const [rr, gg, bb] = px.at(90, 25);
    expect(Math.min(rr, gg, bb)).toBeGreaterThan(240);
    expect(r.hadAlpha).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/flattened/);
  });

  it('keeps the original bytes when nothing changes (no recompression)', async () => {
    const src = await makePhoto(300, 200, 'jpeg');
    const r = await processImage(env, src, { watermark: [], output: out({ format: 'original' }) });
    expect(r.passthrough).toBe(true);
    expect(r.blob).toBe(src);
  });

  it('rejects corrupted files gracefully', async () => {
    const junk = new Blob([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])]);
    await expect(processImage(env, junk, { output: out() })).rejects.toThrow(/Unsupported or corrupted/);
    const truncated = (await makePhoto(100, 100, 'jpeg')).slice(0, 40);
    await expect(processImage(env, truncated, { output: out({ format: 'png' }) })).rejects.toThrow();
  });
});

describe('EXIF orientation', () => {
  async function orientedJpeg(orientation: number): Promise<Blob> {
    const jpeg = new Uint8Array(await (await redBlue()).arrayBuffer());
    // re-encode as JPEG first (redBlue is PNG)
    const c = canvas(200, 100);
    const { loadImage } = await import('@napi-rs/canvas');
    c.getContext('2d').drawImage(await loadImage(Buffer.from(jpeg)), 0, 0);
    const raw = new Uint8Array(await c.encode('jpeg', 95));
    return new Blob([withExifOrientation(raw, orientation)], { type: 'image/jpeg' });
  }

  it('reads the orientation tag', async () => {
    const b = await orientedJpeg(6);
    expect(readExifOrientation(new Uint8Array(await b.arrayBuffer()))).toBe(6);
    expect(readExifOrientation(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBe(1);
  });

  for (const exifAware of [false, true]) {
    it(`orientation 6 rotates 90° clockwise (decoder ${exifAware ? 'applies' : 'ignores'} EXIF)`, async () => {
      const e = createNodeEnv({ exifAware });
      const r = await processImage(e, await orientedJpeg(6), { watermark: [createTextLayer({ text: '' })], output: out({ format: 'png', passthroughIfUnchanged: false }) });
      const px = await readPixels(r.blob);
      expect([px.width, px.height]).toEqual([100, 200]);
      // Rotating CW puts the original left (red) half on top.
      expect(px.at(50, 40)[0]).toBeGreaterThan(200);
      expect(px.at(50, 160)[2]).toBeGreaterThan(200);
    });
  }

  it('orientation 3 rotates 180° and 2 mirrors', async () => {
    const e = createNodeEnv({ exifAware: false });
    const r3 = await readPixels((await processImage(e, await orientedJpeg(3), { output: out({ format: 'png', passthroughIfUnchanged: false }) })).blob);
    expect(r3.at(20, 50)[2]).toBeGreaterThan(200); // blue now on the left
    const r2 = await readPixels((await processImage(e, await orientedJpeg(2), { output: out({ format: 'png', passthroughIfUnchanged: false }) })).blob);
    expect(r2.at(20, 50)[2]).toBeGreaterThan(200);
  });
});

describe('photo edits in the pipeline', () => {
  it('rotate 90 swaps dimensions', async () => {
    const r = await processImage(env, await redBlue(), { edit: { ...defaultEditOps(), rotate90: 90 }, output: out({ format: 'png' }) });
    expect([r.width, r.height]).toEqual([100, 200]);
  });

  it('flip horizontal mirrors pixels', async () => {
    const r = await processImage(env, await redBlue(), { edit: { ...defaultEditOps(), flipH: true }, output: out({ format: 'png' }) });
    const px = await readPixels(r.blob);
    expect(px.at(20, 50)[2]).toBe(255);
    expect(px.at(180, 50)[0]).toBe(255);
  });

  it('crop extracts the normalized rectangle', async () => {
    const r = await processImage(env, await redBlue(), { edit: { ...defaultEditOps(), crop: { x: 0.5, y: 0, w: 0.5, h: 1 } }, output: out({ format: 'png' }) });
    const px = await readPixels(r.blob);
    expect([px.width, px.height]).toEqual([100, 100]);
    expect(px.at(50, 50)[2]).toBe(255);
  });

  it('grayscale removes colour', async () => {
    const edit = { ...defaultEditOps(), adjust: { ...defaultEditOps().adjust, grayscale: true } };
    const r = await processImage(env, await redBlue(), { edit, output: out({ format: 'png' }) });
    const [rr, gg, bb] = (await readPixels(r.blob)).at(50, 50);
    expect(rr).toBe(gg);
    expect(gg).toBe(bb);
  });

  it('applies edit → resize → watermark in order on the export image', async () => {
    const pipeline: Pipeline = {
      edit: { ...defaultEditOps(), rotate90: 90 },
      resize: { ...defaultResize(), mode: 'pixels', width: 50 },
      watermark: [createLogoLayer('none'), createTextLayer()],
      output: out({ format: 'jpeg', quality: 80 }),
    };
    const r = await processImage(env, await redBlue(), pipeline);
    expect([r.width, r.height]).toEqual([50, 100]);
    expect(await sniffBlob(r.blob)).toBe('jpeg');
  });
});
