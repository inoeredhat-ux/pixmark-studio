import { createDomEnv, supportsOffscreen } from '../image-engine/env';
import type { EngineEnv } from '../image-engine/types';
import type { WorkerEnvelope, WorkerReply, WorkerRequest, WorkerResultMap } from './protocol';

export type Priority = 'high' | 'normal' | 'low';
const RANK: Record<Priority, number> = { high: 0, normal: 1, low: 2 };

interface Task {
  id: number;
  request: WorkerRequest;
  priority: Priority;
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  signal?: AbortSignal;
  slot?: Slot;
}

interface Slot {
  worker: Worker | null; // null = main-thread fallback
  task: Task | null;
  controller: AbortController | null;
}

let nextTaskId = 1;

export function abortError(): Error {
  return new DOMException('Processing cancelled', 'AbortError');
}

export function isAbortError(e: unknown): boolean {
  return (e as { name?: string })?.name === 'AbortError';
}

export function workersSupported(): boolean {
  return typeof Worker !== 'undefined' && supportsOffscreen();
}

/**
 * A small pool of image workers with a priority queue and cancellation.
 * Concurrency = number of slots. Falls back to the main thread when Web
 * Workers with OffscreenCanvas are unavailable (older browsers).
 */
export class WorkerPool {
  private slots: Slot[] = [];
  private queue: Task[] = [];
  private size: number;
  private readonly useWorkers: boolean;
  private domEnv: EngineEnv | null = null;

  constructor(size: number) {
    this.size = Math.max(1, size);
    this.useWorkers = workersSupported();
  }

  get concurrency() {
    return this.size;
  }

  get pending() {
    return this.queue.length + this.slots.filter((s) => s.task).length;
  }

  setSize(n: number) {
    this.size = Math.max(1, Math.min(8, Math.round(n)));
    // Retire idle surplus workers; busy ones retire once they finish.
    while (this.slots.length > this.size) {
      const idx = this.slots.findIndex((s) => !s.task);
      if (idx < 0) break;
      this.slots[idx].worker?.terminate();
      this.slots.splice(idx, 1);
    }
    this.pump();
  }

  run<K extends WorkerRequest['type']>(
    request: Extract<WorkerRequest, { type: K }>,
    opts: { priority?: Priority; signal?: AbortSignal } = {},
  ): Promise<WorkerResultMap[K]> {
    return new Promise((resolve, reject) => {
      if (opts.signal?.aborted) return reject(abortError());
      const task: Task = {
        id: nextTaskId++,
        request,
        priority: opts.priority ?? 'normal',
        resolve: resolve as (v: unknown) => void,
        reject,
        signal: opts.signal,
      };
      opts.signal?.addEventListener('abort', () => this.abortTask(task), { once: true });
      const idx = this.queue.findIndex((t) => RANK[t.priority] > RANK[task.priority]);
      if (idx < 0) this.queue.push(task);
      else this.queue.splice(idx, 0, task);
      this.pump();
    });
  }

  /** Cancel everything: queued tasks are rejected, running workers are terminated. */
  cancelAll() {
    const queued = this.queue.splice(0);
    queued.forEach((t) => t.reject(abortError()));
    for (const slot of this.slots) if (slot.task) this.abortTask(slot.task);
  }

  destroy() {
    this.cancelAll();
    this.slots.forEach((s) => s.worker?.terminate());
    this.slots = [];
  }

  private abortTask(task: Task) {
    const qi = this.queue.indexOf(task);
    if (qi >= 0) {
      this.queue.splice(qi, 1);
      task.reject(abortError());
      return;
    }
    const slot = task.slot;
    if (!slot || slot.task !== task) return;
    if (slot.worker) {
      // Terminating is the only way to stop a busy worker immediately.
      slot.worker.terminate();
      slot.worker = this.spawn();
    } else {
      slot.controller?.abort();
    }
    slot.task = null;
    task.reject(abortError());
    this.pump();
  }

  private spawn(): Worker {
    const w = new Worker(new URL('./image.worker.ts', import.meta.url), { type: 'module', name: 'pixmark-image' });
    return w;
  }

  private pump() {
    while (this.queue.length) {
      let slot = this.slots.find((s) => !s.task);
      if (!slot && this.slots.length < this.size) {
        slot = { worker: this.useWorkers ? this.spawn() : null, task: null, controller: null };
        this.slots.push(slot);
      }
      if (!slot) return;
      const task = this.queue.shift()!;
      this.execute(slot, task);
    }
  }

  private finish(slot: Slot, task: Task) {
    if (slot.task !== task) return; // already aborted
    slot.task = null;
    slot.controller = null;
    if (this.slots.length > this.size) {
      slot.worker?.terminate();
      this.slots.splice(this.slots.indexOf(slot), 1);
    }
    this.pump();
  }

  private execute(slot: Slot, task: Task) {
    slot.task = task;
    task.slot = slot;
    if (slot.worker) {
      const worker = slot.worker;
      const onMessage = (e: MessageEvent<WorkerReply>) => {
        if (e.data.taskId !== task.id) return;
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        if (slot.task !== task) return;
        if (e.data.ok) task.resolve(e.data.result);
        else task.reject(e.data.aborted ? abortError() : new Error(e.data.error));
        this.finish(slot, task);
      };
      const onError = (e: ErrorEvent) => {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        if (slot.task !== task) return;
        e.preventDefault?.();
        // A crashed worker (e.g. out of memory) is replaced.
        worker.terminate();
        slot.worker = this.spawn();
        task.reject(new Error(e.message || 'The image worker crashed (the image may be too large for this device).'));
        this.finish(slot, task);
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      const envelope: WorkerEnvelope = { taskId: task.id, request: task.request };
      worker.postMessage(envelope);
    } else {
      const controller = new AbortController();
      slot.controller = controller;
      this.domEnv ??= createDomEnv();
      const env = this.domEnv;
      import('./handlers')
        .then(({ handleRequest }) => handleRequest(env, task.request, controller.signal))
        .then(
          ({ result }) => {
            if (slot.task === task) task.resolve(result);
          },
          (err: Error) => {
            if (slot.task === task) task.reject(err);
          },
        )
        .finally(() => this.finish(slot, task));
    }
  }
}

function defaultConcurrency(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  const mem = typeof navigator !== 'undefined' ? (navigator as { deviceMemory?: number }).deviceMemory ?? 4 : 4;
  if (mem <= 2) return 1;
  return Math.max(1, Math.min(mem >= 8 ? 3 : 2, cores - 1));
}

export const RECOMMENDED_CONCURRENCY = defaultConcurrency();

/** Interactive pool: previews and thumbnails stay responsive during batch jobs. */
export const interactivePool = new WorkerPool(1);
/** Batch pool: export / batch processing with user-configurable concurrency. */
export const batchPool = new WorkerPool(RECOMMENDED_CONCURRENCY);
