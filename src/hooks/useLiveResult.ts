import { useEffect, useState } from 'react';
import type { Pipeline, ProcessResult } from '../image-engine/types';
import { batchPool, isAbortError } from '../workers/pool';
import { useDebounced } from './useDebounced';

/**
 * Encode the active image with the current settings (debounced) so the user
 * sees the real output — real size, real artefacts — before running the batch.
 */
export function useLiveResult(file: File | null, pipeline: Pipeline, delay = 450) {
  const key = useDebounced(JSON.stringify(pipeline), delay);
  const [state, setState] = useState<{ result: ProcessResult | null; url: string | null; loading: boolean; error: string | null }>({
    result: null,
    url: null,
    loading: false,
    error: null,
  });

  useEffect(() => {
    if (!file) {
      setState({ result: null, url: null, loading: false, error: null });
      return;
    }
    const ctrl = new AbortController();
    let url: string | null = null;
    setState((s) => ({ ...s, loading: true, error: null }));
    batchPool
      .run({ type: 'process', file, pipeline: JSON.parse(key) as Pipeline, assets: [] }, { priority: 'high', signal: ctrl.signal })
      .then((result) => {
        if (ctrl.signal.aborted) return;
        url = URL.createObjectURL(result.blob);
        setState({ result, url, loading: false, error: null });
      })
      .catch((e) => {
        if (!isAbortError(e)) setState({ result: null, url: null, loading: false, error: (e as Error).message });
      });
    return () => {
      ctrl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, key]);

  return state;
}
