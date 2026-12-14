/**
 * Run `worker(id)` for every id with at most `concurrency` in flight.
 * Failures are reported per item and never stop the queue. Cancelling the
 * signal stops scheduling new items; in-flight items are expected to observe
 * the same signal.
 */
export async function runQueue<T>(
  ids: T[],
  worker: (id: T) => Promise<void>,
  opts: {
    concurrency: number;
    signal?: AbortSignal;
    onSettled?: (id: T, error: unknown | null, done: number, total: number) => void;
  },
): Promise<{ done: number; failed: number; cancelled: boolean }> {
  const total = ids.length;
  let index = 0;
  let done = 0;
  let failed = 0;
  const limit = Math.max(1, Math.floor(opts.concurrency));

  const lane = async () => {
    while (index < ids.length) {
      if (opts.signal?.aborted) return;
      const id = ids[index++];
      let error: unknown | null = null;
      try {
        await worker(id);
      } catch (e) {
        error = e;
        failed++;
      }
      done++;
      opts.onSettled?.(id, error, done, total);
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, ids.length) }, lane));
  return { done, failed, cancelled: !!opts.signal?.aborted };
}
