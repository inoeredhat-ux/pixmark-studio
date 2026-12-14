import { sniffBlob } from '../image-engine/conversion/format';
import { uid } from '../image-engine/defaults';
import type { InputFormat } from '../image-engine/types';
import { interactivePool } from '../workers/pool';

export interface SourceImage {
  id: string;
  file: File;
  name: string;
  size: number;
  /** Full-resolution, EXIF-oriented size of the original. */
  width: number;
  height: number;
  format: InputFormat | null;
  /** Downscaled proxy used for interactive editing only. */
  preview: ImageBitmap;
  previewW: number;
  previewH: number;
}

export const MAX_FILE_BYTES = 200 * 1024 * 1024;

/** Validate by magic bytes (not just the extension). */
export async function validateImageFile(file: File): Promise<{ ok: true; format: InputFormat } | { ok: false; reason: string }> {
  if (file.size === 0) return { ok: false, reason: 'The file is empty.' };
  if (file.size > MAX_FILE_BYTES) return { ok: false, reason: 'The file is larger than 200 MB.' };
  const format = await sniffBlob(file);
  if (!format) return { ok: false, reason: 'Not a supported image (JPG, PNG, WebP, GIF, BMP, AVIF).' };
  return { ok: true, format };
}

/** Decode a preview proxy in the background worker. The original stays untouched for export. */
export async function loadSource(file: File, maxSize: number): Promise<SourceImage> {
  const v = await validateImageFile(file);
  if (!v.ok) throw new Error(`${file.name}: ${v.reason}`);
  const r = await interactivePool.run({ type: 'preview', file, maxSize }, { priority: 'high' });
  return {
    id: uid('img'),
    file,
    name: file.name,
    size: file.size,
    width: r.width,
    height: r.height,
    format: r.format,
    preview: r.bitmap,
    previewW: r.previewWidth,
    previewH: r.previewHeight,
  };
}

export function closeSource(s: SourceImage | null | undefined): void {
  try {
    s?.preview.close();
  } catch {
    /* already closed */
  }
}

/** Small JPEG data URL used as a recent-project thumbnail (only stored with consent). */
export async function thumbDataUrl(bitmap: ImageBitmap, max = 240): Promise<string> {
  const s = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * s));
  const h = Math.max(1, Math.round(bitmap.height * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.72);
}

/** Open the system file picker programmatically. */
export function pickFiles(opts: { multiple?: boolean; accept?: string } = {}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = !!opts.multiple;
    input.accept = opts.accept ?? 'image/*';
    input.style.display = 'none';
    let settled = false;
    const done = (files: File[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => done(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => done([]));
    document.body.appendChild(input);
    input.click();
  });
}
