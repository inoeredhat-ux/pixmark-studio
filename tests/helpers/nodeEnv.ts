import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import type { EngineCanvas, EngineEnv } from '../../src/image-engine/types';

/** Remove APP1 (EXIF) segments so the decoder cannot apply orientation itself. */
function stripExif(bytes: Uint8Array): Uint8Array {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let o = 2;
  while (o + 4 <= bytes.length && bytes[o] === 0xff) {
    const marker = bytes[o + 1];
    if (marker === 0xda) break;
    const len = (bytes[o + 2] << 8) | bytes[o + 3];
    if (marker !== 0xe1) parts.push(bytes.subarray(o, o + 2 + len));
    o += 2 + len;
  }
  parts.push(bytes.subarray(o));
  return Buffer.concat(parts);
}

/**
 * Engine environment backed by @napi-rs/canvas (Skia), mirroring the browser.
 * exifAware=false simulates a decoder that ignores EXIF so the engine's own
 * orientation handling is exercised.
 */
export function createNodeEnv(opts: { exifAware?: boolean } = {}): EngineEnv {
  const exifAware = opts.exifAware ?? true;
  return {
    appliesExifOrientation: exifAware,
    createCanvas: (w, h) => createCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))) as unknown as EngineCanvas,
    decode: async (blob) => {
      let bytes: Uint8Array = new Uint8Array(await blob.arrayBuffer());
      if (!exifAware) bytes = stripExif(bytes);
      const img = await loadImage(Buffer.from(bytes));
      return { image: img as unknown as EngineCanvas, width: img.width, height: img.height, close() {} };
    },
    encode: async (canvas, mime, quality) => {
      const c = canvas as unknown as Canvas;
      const q = Math.round((quality ?? 0.92) * 100);
      let buf: Buffer;
      if (mime === 'image/jpeg') buf = await c.encode('jpeg', q);
      else if (mime === 'image/webp') buf = await c.encode('webp', q);
      else buf = await c.encode('png');
      return new Blob([new Uint8Array(buf)], { type: mime });
    },
  };
}

export function canvas(w: number, h: number): Canvas {
  return createCanvas(w, h);
}

/** Build a test image blob by drawing on a canvas. */
export async function makeImage(
  w: number,
  h: number,
  draw: (ctx: ReturnType<Canvas['getContext']>) => void,
  format: 'png' | 'jpeg' | 'webp' = 'png',
  quality = 95,
): Promise<Blob> {
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  draw(ctx);
  const buf = format === 'png' ? await c.encode('png') : format === 'jpeg' ? await c.encode('jpeg', quality) : await c.encode('webp', quality);
  return new Blob([new Uint8Array(buf)], { type: `image/${format}` });
}

/** Decode a blob and return a pixel reader. */
export async function readPixels(blob: Blob) {
  const img = await loadImage(Buffer.from(await blob.arrayBuffer()));
  const c = createCanvas(img.width, img.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, img.width, img.height).data;
  return {
    width: img.width,
    height: img.height,
    at(x: number, y: number): [number, number, number, number] {
      const i = (Math.floor(y) * img.width + Math.floor(x)) * 4;
      return [data[i], data[i + 1], data[i + 2], data[i + 3]];
    },
    data,
  };
}

/** A noisy photo-like image (compresses realistically). */
export async function makePhoto(w = 800, h = 600, format: 'png' | 'jpeg' = 'jpeg'): Promise<Blob> {
  return makeImage(
    w,
    h,
    (ctx) => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#1d3b8f');
      g.addColorStop(1, '#f0a35e');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 4000; i++) {
        ctx.fillStyle = `rgba(${(rnd() * 255) | 0},${(rnd() * 255) | 0},${(rnd() * 255) | 0},0.5)`;
        ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 10, 2 + rnd() * 10);
      }
    },
    format,
    95,
  );
}
