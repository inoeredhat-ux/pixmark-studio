import { useState, type ReactNode } from 'react';
import { Segmented } from './controls';

/**
 * Workspace layout for batch tools.
 * Desktop: preview canvas (center) · properties (right) · queue & export (bottom).
 * Mobile: one full-height pane at a time, switched with a touch-friendly tab bar.
 */
export function ToolLayout({
  title,
  subtitle,
  preview,
  panel,
  queue,
  queueCount,
  headerActions,
}: {
  title: string;
  subtitle: string;
  preview: ReactNode;
  panel: ReactNode;
  queue: ReactNode;
  queueCount: number;
  headerActions?: ReactNode;
}) {
  const [tab, setTab] = useState<'queue' | 'preview' | 'settings'>('queue');
  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Desktop header */}
      <div className="hidden items-center gap-4 border-b border-ink-200 bg-white px-5 py-3 lg:flex dark:border-ink-800 dark:bg-ink-850">
        <div className="flex-1">
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="text-xs text-ink-500">{subtitle}</p>
        </div>
        {headerActions}
      </div>
      {/* Mobile tabs */}
      <div className="flex items-center gap-2 border-b border-ink-200 bg-white px-3 py-2 lg:hidden dark:border-ink-800 dark:bg-ink-850">
        <div className="flex-1">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'queue', label: `Photos${queueCount ? ` (${queueCount})` : ''}`, icon: 'batch' },
              { value: 'preview', label: 'Preview', icon: 'eye' },
              { value: 'settings', label: 'Settings', icon: 'sliders' },
            ]}
          />
        </div>
      </div>
      {headerActions && <div className="flex flex-wrap gap-2 border-b border-ink-200 bg-white px-3 py-2 lg:hidden dark:border-ink-800 dark:bg-ink-850">{headerActions}</div>}

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className={`${tab === 'preview' ? 'flex' : 'hidden'} min-h-0 flex-1 lg:flex lg:flex-[1.15]`}>{preview}</div>
          <div
            className={`${tab === 'queue' ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col bg-white lg:flex lg:max-h-[46%] lg:min-h-[240px] lg:border-t lg:border-ink-200 dark:bg-ink-850 lg:dark:border-ink-800`}
          >
            {queue}
          </div>
        </div>
        <aside
          className={`${tab === 'settings' ? 'block' : 'hidden'} scroll-thin w-full overflow-y-auto bg-white lg:block lg:w-[340px] lg:shrink-0 lg:border-l lg:border-ink-200 dark:bg-ink-850 lg:dark:border-ink-800`}
        >
          {panel}
        </aside>
      </div>
    </div>
  );
}

export function PreviewFrame({ children, footer, empty }: { children?: ReactNode; footer?: ReactNode; empty?: ReactNode }) {
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col bg-ink-100 dark:bg-ink-950">
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-3 sm:p-5">{children ?? empty}</div>
      {footer && <div className="border-t border-ink-200 bg-white px-4 py-2 text-xs text-ink-500 dark:border-ink-800 dark:bg-ink-850">{footer}</div>}
    </div>
  );
}
