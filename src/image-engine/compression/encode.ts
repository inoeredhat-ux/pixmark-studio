import { posterize } from '../filters/adjust';
import { MIME } from '../conversion/format';
import type { Ctx2D, EngineCanvas, EngineEnv, ImageFormat } from '../types';

/** PNG is lossless: "quality" maps to colour depth per channel (100 → 8 bits, untouched). */
export function pngBitsForQuality(quality: number): number {
  if (quality >= 100) return 8;
  return Math.max(3, Math.min(7, Math.round(2 + (quality / 100) * 5.5)));
}

export interface EncodeOutcome {
  blob: Blob;
  quality: number;
  /** Format actually produced (a browser may not support WebP encoding). */
  format: ImageFormat;
}

function actualFormat(blob: Blob, requested: ImageFormat): ImageFormat {
  if (blob.type === 'image/png') return 'png';
  if (blob.type === 'image/jpeg') return 'jpeg';
  if (blob.type === 'image/webp') return 'webp';
  return requested;
}

async function encodePngWithBits(env: EngineEnv, canvas: EngineCanvas, bits: number): Promise<Blob> {
  if (bits >= 8) return env.encode(canvas, MIME.png);
  const copy = env.createCanvas(canvas.width, canvas.height);
  const ctx = copy.getContext('2d') as Ctx2D;
  ctx.drawImage(canvas as unknown as CanvasImageSource, 0, 0);
  const img = ctx.getImageData(0, 0, copy.width, copy.height);
  posterize(img.data, copy.width, bits);
  ctx.putImageData(img, 0, 0);
  const blob = await env.encode(copy, MIME.png);
  copy.width = 0;
  copy.height = 0;
  return blob;
}

export async function encodeCanvas(env: EngineEnv, canvas: EngineCanvas, format: ImageFormat, quality: number): Promise<EncodeOutcome> {
  const q = Math.max(1, Math.min(100, Math.round(quality)));
  let blob: Blob;
  if (format === 'png') blob = await encodePngWithBits(env, canvas, pngBitsForQuality(q));
  else blob = await env.encode(canvas, MIME[format], q / 100);
  return { blob, quality: q, format: actualFormat(blob, format) };
}

/**
 * Search the highest quality whose encoded size is ≤ targetBytes. Every
 * candidate is really encoded, so the reported size is verified, never guessed.
 */
export async function encodeToTarget(
  env: EngineEnv,
  canvas: EngineCanvas,
  format: ImageFormat,
  targetBytes: number,
  maxQuality: number,
): Promise<EncodeOutcome & { met: boolean }> {
  const maxQ = Math.max(1, Math.min(100, Math.round(maxQuality)));
  if (format === 'png') {
    let smallest: EncodeOutcome | null = null;
    for (const bits of [8, 7, 6, 5, 4, 3]) {
      if (bits > pngBitsForQuality(maxQ)) continue;
      const blob = await encodePngWithBits(env, canvas, bits);
      const out: EncodeOutcome = { blob, quality: bits === 8 ? 100 : Math.round(((bits - 2) / 5.5) * 100), format: actualFormat(blob, 'png') };
      if (blob.size <= targetBytes) return { ...out, met: true };
      if (!smallest || blob.size < smallest.blob.size) smallest = out;
    }
    return { ...(smallest as EncodeOutcome), met: false };
  }

  const first = await encodeCanvas(env, canvas, format, maxQ);
  if (first.blob.size <= targetBytes) return { ...first, met: true };
  let lo = 1;
  let hi = maxQ - 1;
  let best: EncodeOutcome | null = null;
  let smallest: EncodeOutcome = first;
  for (let i = 0; i < 8 && lo <= hi; i++) {
    const mid = Math.round((lo + hi) / 2);
    const out = await encodeCanvas(env, canvas, format, mid);
    if (out.blob.size < smallest.blob.size) smallest = out;
    if (out.blob.size <= targetBytes) {
      best = out;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (best) return { ...best, met: true };
  return { ...smallest, met: smallest.blob.size <= targetBytes };
}
