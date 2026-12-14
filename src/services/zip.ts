import { Zip, ZipPassThrough } from 'fflate';

export interface ZipEntry {
  name: string;
  blob: Blob;
}

/**
 * Build a ZIP archive locally. Images are already compressed, so entries are
 * stored without deflate (fast, no quality or size penalty). Each produced
 * chunk is wrapped in a Blob immediately so the browser can keep it out of the
 * JS heap; only one source image is read into memory at a time.
 */
export async function createZip(
  entries: ZipEntry[],
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const parts: Blob[] = [];
  let failure: Error | null = null;
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => (finish = resolve));

  const zip = new Zip((err, chunk, final) => {
    if (err) {
      failure = err;
      finish();
      return;
    }
    parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>]));
    if (final) finish();
  });

  const now = new Date();
  for (let i = 0; i < entries.length; i++) {
    if (signal?.aborted) {
      zip.terminate();
      throw new DOMException('ZIP export cancelled', 'AbortError');
    }
    const entry = new ZipPassThrough(entries[i].name);
    entry.mtime = now;
    zip.add(entry);
    const data = new Uint8Array(await entries[i].blob.arrayBuffer());
    entry.push(data, true);
    onProgress?.(i + 1, entries.length);
    if (failure) break;
  }
  zip.end();
  await finished;
  if (failure) throw failure;
  return new Blob(parts, { type: 'application/zip' });
}
