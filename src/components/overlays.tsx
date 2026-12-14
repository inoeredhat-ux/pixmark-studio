import { useEffect, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { useApp } from '../stores/appStore';
import { Icon } from './Icon';

/* ---------------- Modal ---------------- */

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`m-auto w-[calc(100%-2rem)] ${wide ? 'max-w-2xl' : 'max-w-md'} rounded-2xl bg-white p-0 text-ink-800 shadow-2xl backdrop:bg-navy-950/60 dark:bg-ink-850 dark:text-ink-100`}
    >
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <header className="flex items-center justify-between border-b border-ink-200 px-5 py-3 dark:border-ink-800">
            <h2 className="text-base font-semibold">{title}</h2>
            <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close">
              <Icon name="x" />
            </button>
          </header>
          <div className="scroll-thin overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex justify-end gap-2 border-t border-ink-200 px-5 py-3 dark:border-ink-800">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

/* ---------------- Promise-based confirm / prompt ---------------- */

interface DialogRequest {
  kind: 'confirm' | 'prompt';
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  initial?: string;
  placeholder?: string;
  resolve: (v: string | boolean | null) => void;
}

const useDialogs = create<{ current: DialogRequest | null; set: (d: DialogRequest | null) => void }>((set) => ({
  current: null,
  set: (current) => set({ current }),
}));

export function confirmDialog(opts: { title: string; message?: ReactNode; confirmLabel?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => useDialogs.getState().set({ kind: 'confirm', ...opts, resolve: (v) => resolve(v === true) }));
}

export function promptDialog(opts: { title: string; message?: ReactNode; initial?: string; placeholder?: string; confirmLabel?: string }): Promise<string | null> {
  return new Promise((resolve) => useDialogs.getState().set({ kind: 'prompt', ...opts, resolve: (v) => resolve(typeof v === 'string' ? v : null) }));
}

export function DialogHost() {
  const current = useDialogs((s) => s.current);
  const [text, setText] = useState('');
  useEffect(() => setText(current?.initial ?? ''), [current]);
  if (!current) return null;
  const close = (v: string | boolean | null) => {
    useDialogs.getState().set(null);
    current.resolve(v);
  };
  const submit = () => close(current.kind === 'prompt' ? (text.trim() ? text.trim() : null) : true);
  return (
    <Modal
      open
      onClose={() => close(current.kind === 'prompt' ? null : false)}
      title={current.title}
      footer={
        <>
          <button className="btn btn-secondary" onClick={() => close(current.kind === 'prompt' ? null : false)}>
            Cancel
          </button>
          <button className={`btn ${current.danger ? 'btn-danger' : 'btn-primary'}`} onClick={submit} disabled={current.kind === 'prompt' && !text.trim()}>
            {current.confirmLabel ?? 'OK'}
          </button>
        </>
      }
    >
      {current.message && <div className="mb-3 text-sm text-ink-600 dark:text-ink-300">{current.message}</div>}
      {current.kind === 'prompt' && (
        <input
          autoFocus
          className="input"
          value={text}
          placeholder={current.placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && text.trim() && submit()}
          maxLength={120}
        />
      )}
    </Modal>
  );
}

/* ---------------- Bottom sheet (mobile panels) ---------------- */

export function BottomSheet({ open, onClose, title, children, offset = 0 }: { open: boolean; onClose: () => void; title: string; children: ReactNode; offset?: number }) {
  const [expanded, setExpanded] = useState(false);
  if (!open) return null;
  return (
    <div
      style={{ bottom: `calc(${64 + offset}px + env(safe-area-inset-bottom))` }}
      className="fixed inset-x-0 z-30 flex flex-col rounded-t-2xl border-t border-ink-200 bg-white shadow-[0_-8px_30px_rgb(0_0_0/0.18)] dark:border-ink-800 dark:bg-ink-850 lg:hidden">
      <div className="flex items-center gap-2 px-3 pt-1.5">
        <button className="flex flex-1 flex-col items-center py-1" onClick={() => setExpanded(!expanded)} aria-label={expanded ? 'Collapse panel' : 'Expand panel'}>
          <span className="h-1.5 w-10 rounded-full bg-ink-300 dark:bg-ink-600" />
        </button>
      </div>
      <div className="flex items-center justify-between px-4 pb-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close panel">
          <Icon name="down" />
        </button>
      </div>
      <div className={`scroll-thin overflow-y-auto overscroll-contain ${expanded ? 'max-h-[72vh]' : 'max-h-[42vh]'}`}>{children}</div>
    </div>
  );
}

/* ---------------- Toasts ---------------- */

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  const tone = {
    info: 'border-accent-500/40',
    success: 'border-emerald-500/50',
    warning: 'border-amber-500/60',
    error: 'border-red-500/60',
  };
  const icon = { info: 'info', success: 'check', warning: 'alert', error: 'alert' } as const;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-3" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`pointer-events-auto flex w-full max-w-md items-start gap-2 rounded-xl border-l-4 bg-white px-3 py-2.5 text-sm shadow-lg dark:bg-ink-800 ${tone[t.kind]}`} role={t.kind === 'error' ? 'alert' : 'status'}>
          <Icon name={icon[t.kind]} size={18} className={t.kind === 'error' ? 'text-red-500' : t.kind === 'warning' ? 'text-amber-500' : t.kind === 'success' ? 'text-emerald-500' : 'text-accent-500'} />
          <span className="flex-1">{t.text}</span>
          <button className="text-ink-400 hover:text-ink-700" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <Icon name="x" size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
