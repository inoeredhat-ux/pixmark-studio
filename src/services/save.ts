import { idbDelete, idbGet, idbPut } from '../database/db';
import { uniqueName } from '../utils/filename';
import { createZip, type ZipEntry } from './zip';

/* Minimal File System Access API typings (not yet part of lib.dom). */
interface FsPermissionDescriptor {
  mode: 'read' | 'readwrite';
}
export interface DirHandle {
  kind: 'directory';
  name: string;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandle>;
  queryPermission?(d: FsPermissionDescriptor): Promise<PermissionState>;
  requestPermission?(d: FsPermissionDescriptor): Promise<PermissionState>;
}
interface FileHandle {
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
}
type PickerWindow = Window & {
  showDirectoryPicker?: (opts?: { id?: string; mode?: 'readwrite'; startIn?: string }) => Promise<DirHandle>;
  showSaveFilePicker?: (opts?: {
    suggestedName?: string;
    types?: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FileHandle>;
};

const HANDLE_KEY = 'output-directory';

export function fsAccessSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as PickerWindow).showDirectoryPicker === 'function';
}

export function saveFilePickerSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as PickerWindow).showSaveFilePicker === 'function';
}

/** Classic download through an <a download> element (works everywhere, incl. Android). */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser time to start the download before releasing the URL.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function pickOutputDirectory(): Promise<DirHandle | null> {
  const w = window as PickerWindow;
  if (!w.showDirectoryPicker) return null;
  try {
    const handle = await w.showDirectoryPicker({ id: 'pixmark-output', mode: 'readwrite', startIn: 'pictures' });
    await idbPut('handles', handle, HANDLE_KEY);
    return handle;
  } catch (e) {
    if ((e as Error).name === 'AbortError') return null;
    throw e;
  }
}

export async function getOutputDirectory(): Promise<DirHandle | null> {
  if (!fsAccessSupported()) return null;
  try {
    return (await idbGet<DirHandle>('handles', HANDLE_KEY)) ?? null;
  } catch {
    return null;
  }
}

export async function clearOutputDirectory(): Promise<void> {
  await idbDelete('handles', HANDLE_KEY);
}

/** Ensure read/write permission. Must be called from a user gesture to prompt. */
export async function ensureDirPermission(handle: DirHandle): Promise<boolean> {
  const desc: FsPermissionDescriptor = { mode: 'readwrite' };
  if (!handle.queryPermission) return true;
  if ((await handle.queryPermission(desc)) === 'granted') return true;
  if (handle.requestPermission && (await handle.requestPermission(desc)) === 'granted') return true;
  return false;
}

async function exists(dir: DirHandle, name: string): Promise<boolean> {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch {
    return false;
  }
}

/** Write a file into the directory. Existing files are never overwritten. */
export async function writeToDirectory(dir: DirHandle, name: string, blob: Blob, taken = new Set<string>()): Promise<string> {
  let finalName = uniqueName(name, taken);
  while (await exists(dir, finalName)) finalName = uniqueName(name, taken);
  const fh = await dir.getFileHandle(finalName, { create: true });
  const w = await fh.createWritable();
  await w.write(blob);
  await w.close();
  return finalName;
}

/** "Save as…" dialog on desktop browsers that support it; falls back to a download. */
export async function saveSingle(blob: Blob, name: string, preferPicker = true): Promise<'picker' | 'download' | 'cancelled'> {
  const w = window as PickerWindow;
  if (preferPicker && w.showSaveFilePicker) {
    try {
      const ext = name.split('.').pop() || 'png';
      const fh = await w.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: 'Image', accept: { [blob.type || 'image/*']: [`.${ext}`] } }],
      });
      const writable = await fh.createWritable();
      await writable.write(blob);
      await writable.close();
      return 'picker';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
      // SecurityError etc. → fall back to a regular download
    }
  }
  downloadBlob(blob, name);
  return 'download';
}

export function canShareFiles(files: File[]): boolean {
  try {
    return typeof navigator !== 'undefined' && !!navigator.canShare && navigator.canShare({ files });
  } catch {
    return false;
  }
}

/** Native share sheet (Android / mobile browsers). */
export async function shareFiles(files: File[], title = 'PixMark Studio'): Promise<boolean> {
  if (!canShareFiles(files)) return false;
  try {
    await navigator.share({ files, title });
    return true;
  } catch (e) {
    if ((e as Error).name === 'AbortError') return false;
    throw e;
  }
}

export type BatchDestination = 'zip' | 'individual' | 'folder';

export interface BatchSaveResult {
  destination: BatchDestination;
  count: number;
  totalSize: number;
  folderName?: string;
}

/** Save many results: as one ZIP, as individual downloads, or into a chosen folder. */
export async function saveMany(
  files: ZipEntry[],
  destination: BatchDestination,
  opts: { zipName: string; onProgress?: (done: number, total: number) => void; signal?: AbortSignal; dir?: DirHandle | null },
): Promise<BatchSaveResult> {
  const totalSize = files.reduce((s, f) => s + f.blob.size, 0);
  if (destination === 'zip') {
    const zip = await createZip(files, opts.onProgress, opts.signal);
    downloadBlob(zip, opts.zipName);
    return { destination, count: files.length, totalSize: zip.size };
  }
  if (destination === 'folder') {
    const dir = opts.dir ?? (await getOutputDirectory()) ?? (await pickOutputDirectory());
    if (!dir) throw new DOMException('No folder selected', 'AbortError');
    if (!(await ensureDirPermission(dir))) throw new Error('Permission to write to the folder was denied.');
    const taken = new Set<string>();
    for (let i = 0; i < files.length; i++) {
      if (opts.signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
      await writeToDirectory(dir, files[i].name, files[i].blob, taken);
      opts.onProgress?.(i + 1, files.length);
    }
    return { destination, count: files.length, totalSize, folderName: dir.name };
  }
  for (let i = 0; i < files.length; i++) {
    if (opts.signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
    downloadBlob(files[i].blob, files[i].name);
    opts.onProgress?.(i + 1, files.length);
    // Browsers throttle bursts of downloads; space them slightly.
    await new Promise((r) => setTimeout(r, 250));
  }
  return { destination, count: files.length, totalSize };
}
