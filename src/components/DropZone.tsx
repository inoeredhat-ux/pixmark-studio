import { useRef, useState, type ReactNode } from 'react';
import { ACCEPTED_INPUT } from '../image-engine/conversion/format';
import { Icon } from './Icon';

/** Collect image files from a drop event, including dropped folders (Chromium). */
export async function filesFromDataTransfer(dt: DataTransfer): Promise<File[]> {
  const items = Array.from(dt.items ?? []);
  const entries = items.map((i) => (i as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.()).filter(Boolean) as FileSystemEntry[];
  if (!entries.length || entries.every((e) => e.isFile)) return Array.from(dt.files);
  const out: File[] = [];
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      out.push(await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej)));
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      let batch: FileSystemEntry[];
      do {
        batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        for (const e of batch) await walk(e);
      } while (batch.length);
    }
  };
  for (const e of entries) await walk(e);
  return out;
}

/** File drop target + picker. Works with mouse, touch (tap to browse) and keyboard. */
export function DropZone({
  onFiles,
  multiple = true,
  title,
  subtitle,
  compact,
  accept = ACCEPTED_INPUT,
  children,
}: {
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  title: string;
  subtitle?: string;
  compact?: boolean;
  accept?: string;
  children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        const files = await filesFromDataTransfer(e.dataTransfer);
        if (files.length) onFiles(multiple ? files : files.slice(0, 1));
      }}
      className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed text-center transition-colors ${
        over ? 'border-accent-500 bg-accent-500/5' : 'border-ink-300 dark:border-ink-700'
      } ${compact ? 'p-4' : 'p-8 sm:p-12'}`}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-500/10 text-accent-500">
        <Icon name="upload" size={24} />
      </div>
      <div>
        <p className="font-semibold">{title}</p>
        {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" className="btn btn-primary" onClick={() => input.current?.click()}>
          <Icon name="image" size={18} />
          {multiple ? 'Choose photos' : 'Choose photo'}
        </button>
        {children}
      </div>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
      <p className="text-[11px] text-ink-400">Processed locally on this device · nothing is uploaded</p>
    </div>
  );
}
