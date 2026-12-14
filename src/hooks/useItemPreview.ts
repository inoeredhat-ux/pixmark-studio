import { useEffect, useState } from 'react';
import { useApp } from '../stores/appStore';
import type { QueueItem, QueueStore } from '../stores/queueStore';
import { interactivePool, isAbortError } from '../workers/pool';

export interface ItemPreview {
  item: QueueItem;
  bitmap: ImageBitmap;
  width: number;
  height: number;
}

/**
 * Load a downscaled preview proxy for the active queue item (or the first one).
 * The bitmap is closed when the active item changes or the component unmounts.
 */
export function useItemPreview(store: QueueStore, activeId: string | null): { preview: ItemPreview | null; loading: boolean; activeItem: QueueItem | null } {
  const items = store((s) => s.items);
  const maxSize = useApp((s) => s.settings.previewMaxSize);
  const activeItem = items.find((i) => i.id === activeId) ?? items[0] ?? null;
  const fileKey = activeItem?.id ?? null;
  const [preview, setPreview] = useState<ItemPreview | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!activeItem) {
      setPreview(null);
      return;
    }
    const ctrl = new AbortController();
    let bitmap: ImageBitmap | null = null;
    setLoading(true);
    interactivePool
      .run({ type: 'preview', file: activeItem.file, maxSize: Math.min(maxSize, 1400) }, { priority: 'high', signal: ctrl.signal })
      .then((r) => {
        bitmap = r.bitmap;
        if (ctrl.signal.aborted) {
          r.bitmap.close();
          return;
        }
        setPreview({ item: activeItem, bitmap: r.bitmap, width: r.width, height: r.height });
      })
      .catch((e) => {
        if (!isAbortError(e)) setPreview(null);
      })
      .finally(() => !ctrl.signal.aborted && setLoading(false));
    return () => {
      ctrl.abort();
      bitmap?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey, maxSize]);

  return { preview: preview && preview.item.id === fileKey ? { ...preview, item: activeItem! } : null, loading, activeItem };
}
