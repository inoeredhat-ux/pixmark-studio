import type { ImageFormat, InputFormat, OutputFormat } from '../types';

export const MIME: Record<ImageFormat, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export const EXT: Record<ImageFormat, string> = {
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
};

export const ACCEPTED_INPUT = 'image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif';

/** Identify an image from its magic bytes. Returns null for anything we cannot decode. */
export function sniffFormat(bytes: Uint8Array): InputFormat | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  )
    return 'png';
  const ascii = (start: number, len: number) => String.fromCharCode(...bytes.subarray(start, start + len));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'webp';
  if (ascii(0, 4) === 'GIF8') return 'gif';
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'bmp';
  if (ascii(4, 4) === 'ftyp' && /avi[fs]/.test(ascii(8, 4))) return 'avif';
  return null;
}

export async function sniffBlob(blob: Blob): Promise<InputFormat | null> {
  const head = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
  return sniffFormat(head);
}

/** Formats that can carry an alpha channel. */
export function mayHaveAlpha(fmt: InputFormat): boolean {
  return fmt === 'png' || fmt === 'webp' || fmt === 'gif' || fmt === 'avif';
}

/** Resolve the encoder format for an output choice. Non-encodable sources map to PNG. */
export function resolveOutputFormat(choice: OutputFormat, input: InputFormat): ImageFormat {
  if (choice !== 'original') return choice;
  if (input === 'jpeg' || input === 'png' || input === 'webp') return input;
  return 'png';
}

export function formatFromMime(mime: string): ImageFormat | null {
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpeg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return null;
}

export function formatLabel(f: OutputFormat | InputFormat): string {
  return f === 'original' ? 'Original' : f === 'jpeg' ? 'JPG' : f.toUpperCase();
}
