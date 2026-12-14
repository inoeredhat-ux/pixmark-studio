import { EXT } from '../image-engine/conversion/format';
import type { ImageFormat } from '../image-engine/types';

export interface FileNameContext {
  originalName: string;
  index: number;
  width: number;
  height: number;
  format: ImageFormat;
  date?: Date;
}

/** Strip the extension from a file name. */
export function baseName(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(0, i) : name;
}

/** Remove characters that are invalid in file names on Windows, macOS, Linux and Android. */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 180);
  return cleaned || 'image';
}

function pad(n: number, len = 2) {
  return String(n).padStart(len, '0');
}

/**
 * Build an output file name from a pattern.
 * Tokens: {name} {index} {date} {width} {height} {format}; the suffix is appended to the stem.
 */
export function buildFileName(pattern: string, suffix: string, ctx: FileNameContext): string {
  const d = ctx.date ?? new Date();
  const date = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const stem = (pattern || '{name}')
    .replace(/\{name\}/g, baseName(ctx.originalName))
    .replace(/\{index\}/g, pad(ctx.index, 3))
    .replace(/\{date\}/g, date)
    .replace(/\{width\}/g, String(ctx.width))
    .replace(/\{height\}/g, String(ctx.height))
    .replace(/\{format\}/g, EXT[ctx.format]);
  return `${sanitizeFileName(stem + (suffix || ''))}.${EXT[ctx.format]}`;
}

/** Make `name` unique against `taken` (case-insensitive) by adding " (2)", " (3)"… */
export function uniqueName(name: string, taken: Set<string>): string {
  const lower = (s: string) => s.toLowerCase();
  if (!taken.has(lower(name))) {
    taken.add(lower(name));
    return name;
  }
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 2; ; i++) {
    const candidate = `${stem} (${i})${ext}`;
    if (!taken.has(lower(candidate))) {
      taken.add(lower(candidate));
      return candidate;
    }
  }
}
