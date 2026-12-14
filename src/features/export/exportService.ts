import { formatLabel } from '../../image-engine/conversion/format';
import type { Pipeline, ProcessResult } from '../../image-engine/types';
import {
  canShareFiles,
  downloadBlob,
  getOutputDirectory,
  saveMany,
  saveSingle,
  shareFiles,
  writeToDirectory,
  ensureDirPermission,
  type BatchDestination,
} from '../../services/save';
import { toast, useApp } from '../../stores/appStore';
import type { QueueItem } from '../../stores/queueStore';
import { useRecents } from '../../stores/recentsStore';
import { batchPool } from '../../workers/pool';
import type { AssetBlob } from '../../workers/protocol';
import { buildFileName, uniqueName } from '../../utils/filename';
import { formatBytes } from '../../utils/format';

export function resultFileName(originalName: string, index: number, r: ProcessResult): string {
  const s = useApp.getState().settings;
  return buildFileName(s.filenamePattern, s.filenameSuffix, {
    originalName,
    index: index + 1,
    width: r.width,
    height: r.height,
    format: r.format,
  });
}

/** Names for a set of results, guaranteed unique (nothing is ever overwritten). */
export function namedResults(items: QueueItem[]): { name: string; blob: Blob }[] {
  const taken = new Set<string>();
  return items
    .filter((it) => it.result)
    .map((it, i) => ({ name: uniqueName(resultFileName(it.name, i, it.result!), taken), blob: it.result!.blob }));
}

export async function saveQueueResults(
  items: QueueItem[],
  destination: BatchDestination,
  tool: string,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const files = namedResults(items);
  if (!files.length) {
    toast('info', 'Process the images first — there is nothing to export yet.');
    return;
  }
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const zipName = `pixmark-${tool}-${stamp}.zip`;
  try {
    const r = await saveMany(files, destination, { zipName, onProgress });
    const format = [...new Set(items.map((i) => i.result && formatLabel(i.result.format)))].filter(Boolean).join(', ');
    await useRecents.getState().addExport({
      name: destination === 'zip' ? zipName : r.folderName ? `${r.count} files → ${r.folderName}` : `${r.count} files`,
      count: r.count,
      totalSize: r.totalSize,
      format,
      tool,
      destination: destination === 'individual' ? 'download' : destination,
    });
    toast(
      'success',
      destination === 'zip'
        ? `ZIP with ${r.count} images (${formatBytes(r.totalSize)}) downloaded.`
        : destination === 'folder'
          ? `${r.count} images saved to “${r.folderName}”.`
          : `${r.count} downloads started.`,
    );
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
    toast('error', `Export failed: ${(e as Error).message}`);
  }
}

export async function saveQueueItem(item: QueueItem, index: number, tool: string): Promise<void> {
  if (!item.result) return;
  const name = resultFileName(item.name, index, item.result);
  await saveBlobWithPreference(item.result.blob, name, tool, item.result);
}

export async function shareQueueResults(items: QueueItem[], tool: string): Promise<void> {
  const files = namedResults(items).map((f) => new File([f.blob], f.name, { type: f.blob.type }));
  if (!canShareFiles(files)) {
    toast('info', 'Sharing files is not supported in this browser. Use Download instead.');
    return;
  }
  try {
    if (await shareFiles(files)) {
      await useRecents.getState().addExport({ name: `${files.length} shared`, count: files.length, totalSize: files.reduce((s, f) => s + f.size, 0), format: '', tool, destination: 'share' });
    }
  } catch (e) {
    toast('error', `Share failed: ${(e as Error).message}`);
  }
}

/** Save a single blob according to the user's save preference (folder or download). */
export async function saveBlobWithPreference(blob: Blob, name: string, tool: string, r?: ProcessResult, mode: 'auto' | 'picker' = 'auto'): Promise<boolean> {
  const settings = useApp.getState().settings;
  let destination: 'download' | 'folder' = 'download';
  let finalName = name;
  try {
    if (mode === 'picker') {
      const res = await saveSingle(blob, name, true);
      if (res === 'cancelled') return false;
    } else if (settings.saveMode === 'folder') {
      const dir = await getOutputDirectory();
      if (dir && (await ensureDirPermission(dir))) {
        finalName = await writeToDirectory(dir, name, blob);
        destination = 'folder';
      } else {
        downloadBlob(blob, name);
      }
    } else {
      downloadBlob(blob, name);
    }
  } catch (e) {
    toast('error', `Could not save the file: ${(e as Error).message}`);
    return false;
  }
  await useRecents.getState().addExport({
    name: finalName,
    count: 1,
    totalSize: blob.size,
    format: r ? formatLabel(r.format) : '',
    tool,
    destination,
  });
  toast('success', destination === 'folder' ? `Saved ${finalName}` : `Downloaded ${finalName} (${formatBytes(blob.size)})`);
  return true;
}

/** Run the full-resolution pipeline on an original file in a worker (used by Studio and Editor). */
export async function renderOriginal(file: File, pipeline: Pipeline, assets: AssetBlob[] = []): Promise<ProcessResult> {
  return batchPool.run({ type: 'process', file, pipeline, assets }, { priority: 'high' });
}
