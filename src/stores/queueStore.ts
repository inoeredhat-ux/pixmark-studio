import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { uid } from '../image-engine/defaults';
import type { InputFormat, Pipeline, ProcessResult } from '../image-engine/types';
import { validateImageFile } from '../services/imageLoader';
import { batchPool, interactivePool, isAbortError } from '../workers/pool';
import type { AssetBlob } from '../workers/protocol';
import { runQueue } from '../workers/queue';
import { toast, useApp } from './appStore';

export type ItemStatus = 'pending' | 'processing' | 'done' | 'error';

export interface QueueItem {
  id: string;
  file: File;
  name: string;
  size: number;
  status: ItemStatus;
  selected: boolean;
  error?: string;
  result?: ProcessResult;
  thumbUrl?: string;
  width?: number;
  height?: number;
  format?: InputFormat | null;
}

export interface Job {
  pipeline: Pipeline;
  assets: AssetBlob[];
}

interface QueueState {
  items: QueueItem[];
  running: boolean;
  progress: { done: number; total: number; failed: number };
  /** Bumped when settings change so stale results can be flagged. */
  addFiles(files: File[]): Promise<number>;
  remove(ids: string[]): void;
  removeSelected(): void;
  clear(): void;
  toggle(id: string): void;
  selectAll(v: boolean): void;
  process(job: (item: QueueItem) => Job, which?: 'all' | 'selected' | 'failed' | string[]): Promise<void>;
  cancel(): void;
  doneItems(): QueueItem[];
}

export type QueueStore = UseBoundStore<StoreApi<QueueState>>;

export const QUEUE_SOFT_LIMIT = 500;

export function createQueueStore(key: string): QueueStore {
  let controller: AbortController | null = null;

  const store = create<QueueState>((set, get) => {
    const patch = (id: string, p: Partial<QueueItem>) =>
      set({ items: get().items.map((it) => (it.id === id ? { ...it, ...p } : it)) });

    const revoke = (items: QueueItem[]) => items.forEach((it) => it.thumbUrl && URL.revokeObjectURL(it.thumbUrl));

    const makeThumbs = (items: QueueItem[]) => {
      for (const it of items) {
        interactivePool
          .run({ type: 'thumb', file: it.file, size: 240 }, { priority: 'low' })
          .then((t) => {
            if (!get().items.some((x) => x.id === it.id)) return;
            patch(it.id, { thumbUrl: URL.createObjectURL(t.blob), width: t.width, height: t.height, format: t.format });
          })
          .catch((e) => {
            if (!isAbortError(e)) patch(it.id, { status: 'error', error: 'Could not read this image (corrupted?).' });
          });
      }
    };

    return {
      items: [],
      running: false,
      progress: { done: 0, total: 0, failed: 0 },

      async addFiles(files) {
        const accepted: QueueItem[] = [];
        const rejected: string[] = [];
        const existing = get().items.length;
        for (const file of files) {
          if (existing + accepted.length >= QUEUE_SOFT_LIMIT) {
            rejected.push(`${file.name} (queue limit ${QUEUE_SOFT_LIMIT})`);
            continue;
          }
          const v = await validateImageFile(file);
          if (!v.ok) {
            rejected.push(file.name);
            continue;
          }
          accepted.push({ id: uid('q'), file, name: file.name, size: file.size, status: 'pending', selected: true, format: v.format });
        }
        if (accepted.length) {
          set({ items: [...get().items, ...accepted] });
          makeThumbs(accepted);
        }
        if (rejected.length) {
          toast('warning', `Skipped ${rejected.length} unsupported file${rejected.length > 1 ? 's' : ''}: ${rejected.slice(0, 3).join(', ')}${rejected.length > 3 ? '…' : ''}`);
        }
        return accepted.length;
      },

      remove(ids) {
        const set_ = new Set(ids);
        const gone = get().items.filter((it) => set_.has(it.id));
        if (get().running && gone.some((it) => it.status === 'processing')) {
          toast('info', 'Items being processed will be removed when they finish.');
        }
        revoke(gone);
        set({ items: get().items.filter((it) => !set_.has(it.id)) });
      },

      removeSelected() {
        get().remove(get().items.filter((it) => it.selected).map((it) => it.id));
      },

      clear() {
        if (get().running) get().cancel();
        revoke(get().items);
        set({ items: [], progress: { done: 0, total: 0, failed: 0 } });
      },

      toggle(id) {
        set({ items: get().items.map((it) => (it.id === id ? { ...it, selected: !it.selected } : it)) });
      },

      selectAll(v) {
        set({ items: get().items.map((it) => ({ ...it, selected: v })) });
      },

      async process(job, which = 'all') {
        if (get().running) return;
        const items = get().items;
        let targets: QueueItem[];
        if (Array.isArray(which)) targets = items.filter((it) => which.includes(it.id));
        else if (which === 'selected') targets = items.filter((it) => it.selected);
        else if (which === 'failed') targets = items.filter((it) => it.status === 'error');
        else targets = items;
        if (!targets.length) {
          toast('info', which === 'failed' ? 'There are no failed items to retry.' : 'Add or select images first.');
          return;
        }
        controller = new AbortController();
        const signal = controller.signal;
        const ids = targets.map((t) => t.id);
        set({
          running: true,
          progress: { done: 0, total: ids.length, failed: 0 },
          items: get().items.map((it) => (ids.includes(it.id) ? { ...it, status: 'pending', error: undefined, result: undefined } : it)),
        });
        useApp.getState().setActiveWork(`queue:${key}`, true);

        const res = await runQueue(
          ids,
          async (id) => {
            const item = get().items.find((it) => it.id === id);
            if (!item) return;
            patch(id, { status: 'processing' });
            try {
              const { pipeline, assets } = job(item);
              const result = await batchPool.run({ type: 'process', file: item.file, pipeline, assets }, { signal });
              patch(id, { status: 'done', result, width: item.width ?? result.width, height: item.height ?? result.height });
            } catch (e) {
              if (isAbortError(e)) {
                patch(id, { status: 'pending' });
                return;
              }
              patch(id, { status: 'error', error: (e as Error).message || 'Processing failed' });
              throw e;
            }
          },
          {
            concurrency: batchPool.concurrency,
            signal,
            onSettled: (_id, err, done) => {
              const p = get().progress;
              set({ progress: { ...p, done, failed: p.failed + (err ? 1 : 0) } });
            },
          },
        );
        controller = null;
        set({ running: false });
        useApp.getState().setActiveWork(`queue:${key}`, false);
        if (res.cancelled) {
          set({ items: get().items.map((it) => (it.status === 'processing' ? { ...it, status: 'pending' } : it)) });
          toast('info', 'Processing cancelled.');
        } else if (res.failed) toast('warning', `${res.done - res.failed} processed, ${res.failed} failed. You can retry the failed items.`);
        else toast('success', `${res.done} image${res.done === 1 ? '' : 's'} processed.`);
      },

      cancel() {
        controller?.abort();
      },

      doneItems() {
        return get().items.filter((it) => it.status === 'done' && it.result);
      },
    };
  });
  return store;
}

export const queues = {
  batch: createQueueStore('batch'),
  resize: createQueueStore('resize'),
  compress: createQueueStore('compress'),
  convert: createQueueStore('convert'),
};

export type QueueKey = keyof typeof queues;
