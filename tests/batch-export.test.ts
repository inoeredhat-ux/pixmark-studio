import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { applyAdjustments, hasTransparency, isNeutral, posterize, sharpen } from '../src/image-engine/filters/adjust';
import { defaultAdjustments, defaultOutput, createTextLayer } from '../src/image-engine/defaults';
import { processImage } from '../src/image-engine/pipeline';
import { buildFileName, sanitizeFileName, uniqueName } from '../src/utils/filename';
import { formatBytes, savedPercent } from '../src/utils/format';
import { runQueue } from '../src/workers/queue';
import { createZip } from '../src/services/zip';
import { createNodeEnv, makePhoto } from './helpers/nodeEnv';

describe('batch queue', () => {
  it('never exceeds the concurrency limit and processes every item', async () => {
    let inFlight = 0;
    let peak = 0;
    const seen: number[] = [];
    const ids = Array.from({ length: 120 }, (_, i) => i);
    const res = await runQueue(
      ids,
      async (id) => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 1 + (id % 3)));
        seen.push(id);
        inFlight--;
      },
      { concurrency: 3 },
    );
    expect(peak).toBe(3);
    expect(res).toEqual({ done: 120, failed: 0, cancelled: false });
    expect(new Set(seen).size).toBe(120);
  });

  it('isolates failures and reports progress', async () => {
    const progress: number[] = [];
    const failedIds: number[] = [];
    const res = await runQueue(
      [1, 2, 3, 4, 5],
      async (id) => {
        if (id % 2 === 0) throw new Error('boom');
      },
      {
        concurrency: 2,
        onSettled: (id, err, done) => {
          progress.push(done);
          if (err) failedIds.push(id);
        },
      },
    );
    expect(res.failed).toBe(2);
    expect(failedIds.sort()).toEqual([2, 4]);
    expect(progress).toEqual([1, 2, 3, 4, 5]);
  });

  it('stops scheduling after cancellation', async () => {
    const ctrl = new AbortController();
    let started = 0;
    const res = await runQueue(
      Array.from({ length: 50 }, (_, i) => i),
      async () => {
        started++;
        if (started === 5) ctrl.abort();
        await new Promise((r) => setTimeout(r, 2));
      },
      { concurrency: 2, signal: ctrl.signal },
    );
    expect(res.cancelled).toBe(true);
    expect(started).toBeLessThan(10);
  });

  it('retry: re-running only the failed ids succeeds', async () => {
    const attempts = new Map<number, number>();
    const work = async (id: number) => {
      const n = (attempts.get(id) ?? 0) + 1;
      attempts.set(id, n);
      if (id === 3 && n === 1) throw new Error('transient');
    };
    const failed: number[] = [];
    await runQueue([1, 2, 3], work, { concurrency: 2, onSettled: (id, e) => e && failed.push(id) });
    expect(failed).toEqual([3]);
    const retry = await runQueue(failed, work, { concurrency: 2 });
    expect(retry.failed).toBe(0);
  });

  it('processes a real batch of images through the engine with bounded concurrency', async () => {
    const env = createNodeEnv();
    const photos = await Promise.all(Array.from({ length: 6 }, () => makePhoto(320, 240, 'jpeg')));
    const results: number[] = [];
    await runQueue(
      photos.map((_, i) => i),
      async (i) => {
        const r = await processImage(env, photos[i], { watermark: [createTextLayer()], output: { ...defaultOutput(), format: 'webp' } });
        results[i] = r.outputSize;
      },
      { concurrency: 2 },
    );
    expect(results.filter((s) => s > 0)).toHaveLength(6);
  });
});

describe('filters', () => {
  it('neutral adjustments are a no-op', () => {
    const d = new Uint8ClampedArray([10, 20, 30, 255]);
    applyAdjustments(d, 1, 1, defaultAdjustments());
    expect(Array.from(d)).toEqual([10, 20, 30, 255]);
    expect(isNeutral(defaultAdjustments())).toBe(true);
  });

  it('brightness raises values, alpha untouched', () => {
    const d = new Uint8ClampedArray([100, 100, 100, 77]);
    applyAdjustments(d, 1, 1, { ...defaultAdjustments(), brightness: 50 });
    expect(d[0]).toBeGreaterThan(100);
    expect(d[3]).toBe(77);
  });

  it('contrast pushes values away from mid-grey', () => {
    const d = new Uint8ClampedArray([200, 200, 200, 255, 50, 50, 50, 255]);
    applyAdjustments(d, 2, 1, { ...defaultAdjustments(), contrast: 50 });
    expect(d[0]).toBeGreaterThan(200);
    expect(d[4]).toBeLessThan(50);
  });

  it('saturation -100 equals grayscale', () => {
    const a = new Uint8ClampedArray([200, 50, 20, 255]);
    applyAdjustments(a, 1, 1, { ...defaultAdjustments(), saturation: -100 });
    expect(a[0]).toBe(a[1]);
    expect(a[1]).toBe(a[2]);
  });

  it('sharpen increases local contrast', () => {
    const w = 5;
    const d = new Uint8ClampedArray(w * w * 4).fill(100);
    const center = (2 * w + 2) * 4;
    d[center] = 150;
    sharpen(d, w, w, 1);
    expect(d[center]).toBeGreaterThan(150);
  });

  it('posterize limits the number of levels', () => {
    const d = new Uint8ClampedArray(256 * 4);
    for (let i = 0; i < 256; i++) d.set([i, i, i, 255], i * 4);
    posterize(d, 256, 3);
    const levels = new Set<number>();
    for (let i = 0; i < 256; i++) levels.add(d[i * 4]);
    expect(levels.size).toBeLessThanOrEqual(8);
  });

  it('detects transparency', () => {
    expect(hasTransparency(new Uint8ClampedArray([0, 0, 0, 255]))).toBe(false);
    expect(hasTransparency(new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 10]))).toBe(true);
  });
});

describe('export', () => {
  const ctx = { originalName: 'Holiday.Photo.JPG', index: 7, width: 1080, height: 1350, format: 'webp' as const, date: new Date(2026, 0, 5) };

  it('builds file names from patterns and suffixes', () => {
    expect(buildFileName('{name}', '_pixmark', ctx)).toBe('Holiday.Photo_pixmark.webp');
    expect(buildFileName('{date}-{index}-{width}x{height}', '', ctx)).toBe('20260105-007-1080x1350.webp');
    expect(buildFileName('', '', { ...ctx, format: 'jpeg' })).toBe('Holiday.Photo.jpg');
  });

  it('sanitizes unsafe characters', () => {
    expect(sanitizeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe('a_b_c_d_e_f_g_h_i_j');
    expect(sanitizeFileName('   ')).toBe('image');
  });

  it('never produces duplicate names (no overwrites)', () => {
    const taken = new Set<string>();
    expect(uniqueName('a.jpg', taken)).toBe('a.jpg');
    expect(uniqueName('a.jpg', taken)).toBe('a (2).jpg');
    expect(uniqueName('A.JPG', taken)).toBe('A (3).JPG');
  });

  it('creates a valid ZIP archive with every file intact', async () => {
    const files = [
      { name: 'one.txt', blob: new Blob(['hello']) },
      { name: 'two.bin', blob: new Blob([new Uint8Array([1, 2, 3, 250])]) },
      { name: 'photo.jpg', blob: await makePhoto(64, 64, 'jpeg') },
    ];
    const progress: number[] = [];
    const zip = await createZip(files, (d) => progress.push(d));
    expect(zip.type).toBe('application/zip');
    const entries = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(Object.keys(entries).sort()).toEqual(['one.txt', 'photo.jpg', 'two.bin']);
    expect(strFromU8(entries['one.txt'])).toBe('hello');
    expect(Array.from(entries['two.bin'])).toEqual([1, 2, 3, 250]);
    expect(entries['photo.jpg'].length).toBe(files[2].blob.size);
    expect(progress).toEqual([1, 2, 3]);
  });

  it('cancels ZIP creation', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(createZip([{ name: 'a', blob: new Blob(['a']) }], undefined, ctrl.signal)).rejects.toThrow(/cancelled/);
  });

  it('formats sizes and savings', () => {
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(savedPercent(1000, 250)).toBe(75);
    expect(savedPercent(1000, 1100)).toBe(-10);
  });
});
