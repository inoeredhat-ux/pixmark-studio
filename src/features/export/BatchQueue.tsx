import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Badge, ProgressBar } from '../../components/controls';
import { DropZone, filesFromDataTransfer } from '../../components/DropZone';
import { Icon } from '../../components/Icon';
import { confirmDialog } from '../../components/overlays';
import { ACCEPTED_INPUT, formatLabel } from '../../image-engine/conversion/format';
import { fsAccessSupported, type BatchDestination } from '../../services/save';
import type { Job, QueueItem, QueueStore } from '../../stores/queueStore';
import { formatBytes, savedPercent } from '../../utils/format';
import { saveQueueItem, saveQueueResults, shareQueueResults } from './exportService';

function StatusBadge({ item }: { item: QueueItem }) {
  switch (item.status) {
    case 'processing':
      return <Badge tone="blue">Processing…</Badge>;
    case 'done':
      return <Badge tone="green">Done</Badge>;
    case 'error':
      return <Badge tone="red">Failed</Badge>;
    default:
      return <Badge>Pending</Badge>;
  }
}

function ResultMeta({ item }: { item: QueueItem }) {
  const r = item.result;
  if (!r) {
    return (
      <span>
        {item.width ? `${item.width}×${item.height} · ` : ''}
        {formatBytes(item.size)}
        {item.format ? ` · ${formatLabel(item.format)}` : ''}
      </span>
    );
  }
  const pct = savedPercent(r.originalSize, r.outputSize);
  return (
    <span>
      {r.width}×{r.height} · {formatBytes(r.originalSize)} → <strong className="font-semibold text-ink-700 dark:text-ink-200">{formatBytes(r.outputSize)}</strong>{' '}
      <span className={pct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}>
        ({pct >= 0 ? `−${pct}` : `+${Math.abs(pct)}`}%)
      </span>{' '}
      · {formatLabel(r.format)}
    </span>
  );
}

export function BatchQueue({
  store,
  job,
  tool,
  processLabel = 'Process',
  activeId,
  onActivate,
  emptyHint,
  compact,
  extraActions,
}: {
  store: QueueStore;
  job: (item: QueueItem) => Job;
  tool: string;
  processLabel?: string;
  activeId?: string | null;
  onActivate?: (id: string) => void;
  emptyHint?: string;
  compact?: boolean;
  extraActions?: ReactNode;
}) {
  const { items, running, progress } = store();
  const input = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState<{ done: number; total: number } | null>(null);

  const counts = useMemo(() => {
    let done = 0;
    let failed = 0;
    let selected = 0;
    let saved = 0;
    let before = 0;
    for (const it of items) {
      if (it.status === 'done' && it.result) {
        done++;
        saved += it.result.outputSize;
        before += it.result.originalSize;
      }
      if (it.status === 'error') failed++;
      if (it.selected) selected++;
    }
    return { done, failed, selected, saved, before };
  }, [items]);

  const add = (files: File[]) => void store.getState().addFiles(files);
  const allSelected = items.length > 0 && counts.selected === items.length;
  const doneItems = items.filter((i) => i.status === 'done' && i.result);

  const exportAll = async (dest: BatchDestination) => {
    setExporting({ done: 0, total: doneItems.length });
    await saveQueueResults(doneItems, dest, tool, (done, total) => setExporting({ done, total }));
    setExporting(null);
  };

  if (!items.length) {
    return (
      <div className="p-3 sm:p-4">
        <DropZone onFiles={add} title="Drop photos here" subtitle={emptyHint ?? 'Add one or many images (JPG, PNG, WebP). Folders work too.'} compact={compact} />
      </div>
    );
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      onDragOver={(e) => e.preventDefault()}
      onDrop={async (e) => {
        e.preventDefault();
        add(await filesFromDataTransfer(e.dataTransfer));
      }}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-ink-200 px-3 py-2 dark:border-ink-800">
        <label className="flex min-h-10 cursor-pointer items-center gap-2 pr-2 text-sm font-medium">
          <input type="checkbox" className="h-4 w-4 accent-accent-500" checked={allSelected} onChange={(e) => store.getState().selectAll(e.target.checked)} aria-label="Select all" />
          {items.length} image{items.length === 1 ? '' : 's'}
          {counts.selected > 0 && counts.selected < items.length && <span className="text-ink-400">· {counts.selected} selected</span>}
        </label>
        <div className="flex-1" />
        <button className="btn btn-secondary" onClick={() => input.current?.click()} disabled={running}>
          <Icon name="plus" size={16} /> Add
        </button>
        <button className="btn btn-ghost" onClick={() => store.getState().removeSelected()} disabled={!counts.selected || running} title="Remove selected">
          <Icon name="trash" size={16} /> <span className="hidden sm:inline">Remove</span>
        </button>
        <button
          className="btn btn-ghost"
          onClick={async () => {
            if (await confirmDialog({ title: 'Clear the queue?', message: 'All images and results in this queue will be removed. Your original files are not affected.', confirmLabel: 'Clear', danger: true }))
              store.getState().clear();
          }}
        >
          <Icon name="x" size={16} /> <span className="hidden sm:inline">Clear</span>
        </button>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPTED_INPUT}
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length) add(files);
          }}
        />
      </div>

      {/* Items */}
      <ul className="scroll-thin min-h-0 flex-1 divide-y divide-ink-100 overflow-y-auto dark:divide-ink-800" aria-label="Image queue">
        {items.map((it, index) => (
          <li
            key={it.id}
            className={`flex items-center gap-3 px-3 py-2 ${activeId === it.id ? 'bg-accent-500/6' : ''}`}
            style={{ contentVisibility: 'auto', containIntrinsicSize: '64px' }}
          >
            <input type="checkbox" className="h-4 w-4 shrink-0 accent-accent-500" checked={it.selected} onChange={() => store.getState().toggle(it.id)} aria-label={`Select ${it.name}`} />
            <button
              className={`checker h-12 w-12 shrink-0 overflow-hidden rounded-lg border ${activeId === it.id ? 'border-accent-500 ring-2 ring-accent-500/30' : 'border-ink-200 dark:border-ink-700'}`}
              onClick={() => onActivate?.(it.id)}
              title="Preview this image"
              aria-label={`Preview ${it.name}`}
            >
              {it.thumbUrl ? <img src={it.thumbUrl} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" /> : <span className="block h-full w-full animate-pulse bg-ink-200 dark:bg-ink-800" />}
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-medium" title={it.name}>
                  {it.name}
                </span>
                <StatusBadge item={it} />
              </div>
              <div className="truncate text-xs text-ink-500">
                {it.status === 'error' ? <span className="text-red-600 dark:text-red-400">{it.error}</span> : <ResultMeta item={it} />}
              </div>
              {it.result?.warnings.filter((w) => !/preserved|No changes/.test(w)).map((w) => (
                <div key={w} className="truncate text-[11px] text-amber-600 dark:text-amber-400" title={w}>
                  ⚠ {w}
                </div>
              ))}
            </div>
            <div className="flex shrink-0 items-center">
              {it.status === 'done' && (
                <button className="btn btn-ghost btn-icon" onClick={() => void saveQueueItem(it, index, tool)} title="Download" aria-label={`Download ${it.name}`}>
                  <Icon name="download" size={18} />
                </button>
              )}
              {it.status === 'error' && (
                <button className="btn btn-ghost btn-icon" onClick={() => void store.getState().process(job, [it.id])} disabled={running} title="Retry" aria-label={`Retry ${it.name}`}>
                  <Icon name="refresh" size={18} />
                </button>
              )}
              <button className="btn btn-ghost btn-icon" onClick={() => store.getState().remove([it.id])} disabled={running && it.status === 'processing'} title="Remove" aria-label={`Remove ${it.name}`}>
                <Icon name="x" size={18} />
              </button>
            </div>
          </li>
        ))}
      </ul>

      {/* Progress + actions */}
      <div className="flex flex-col gap-2 border-t border-ink-200 bg-ink-50/60 px-3 py-2.5 dark:border-ink-800 dark:bg-ink-900/40">
        {(running || exporting) && (
          <div className="flex items-center gap-3">
            <div className="flex-1">
              <ProgressBar value={exporting ? exporting.done / Math.max(1, exporting.total) : progress.done / Math.max(1, progress.total)} label="Progress" />
            </div>
            <span className="w-36 text-right text-xs tabular-nums text-ink-500">
              {exporting
                ? `Exporting ${exporting.done}/${exporting.total}`
                : `${progress.done}/${progress.total} · ${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%${progress.failed ? ` · ${progress.failed} failed` : ''}`}
            </span>
            {running && (
              <button className="btn btn-secondary" onClick={() => store.getState().cancel()}>
                <Icon name="stop" size={16} /> Cancel
              </button>
            )}
          </div>
        )}
        {!running && counts.done > 0 && counts.before > 0 && (
          <p className="text-xs text-ink-500">
            {counts.done} ready · {formatBytes(counts.before)} → {formatBytes(counts.saved)} ({savedPercent(counts.before, counts.saved)}% saved)
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" onClick={() => void store.getState().process(job, counts.selected && counts.selected < items.length ? 'selected' : 'all')} disabled={running}>
            <Icon name="play" size={16} />
            {processLabel} {counts.selected && counts.selected < items.length ? `${counts.selected} selected` : `all (${items.length})`}
          </button>
          {counts.failed > 0 && (
            <button className="btn btn-secondary" onClick={() => void store.getState().process(job, 'failed')} disabled={running}>
              <Icon name="refresh" size={16} /> Retry failed ({counts.failed})
            </button>
          )}
          {extraActions}
          <div className="flex-1" />
          <button className="btn btn-secondary" onClick={() => void exportAll('zip')} disabled={!counts.done || running || !!exporting}>
            <Icon name="zip" size={16} /> ZIP ({counts.done})
          </button>
          {fsAccessSupported() && (
            <button className="btn btn-secondary" onClick={() => void exportAll('folder')} disabled={!counts.done || running || !!exporting} title="Save into a folder on this computer">
              <Icon name="folder" size={16} /> <span className="hidden sm:inline">Save to folder</span>
            </button>
          )}
          <button className="btn btn-ghost" onClick={() => void exportAll('individual')} disabled={!counts.done || running || !!exporting} title="Download each file separately">
            <Icon name="download" size={16} /> <span className="hidden sm:inline">Each</span>
          </button>
          {typeof navigator !== 'undefined' && !!navigator.canShare && (
            <button className="btn btn-ghost" onClick={() => void shareQueueResults(doneItems, tool)} disabled={!counts.done || running} title="Share">
              <Icon name="share" size={16} /> <span className="hidden sm:inline">Share</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
