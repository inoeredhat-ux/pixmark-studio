import { useId, useState, type ReactNode } from 'react';
import { toHex } from '../image-engine/color';
import { Icon, type IconName } from './Icon';

export function Field({ label, children, hint, htmlFor }: { label: ReactNode; children: ReactNode; hint?: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && <p className="text-[11px] leading-snug text-ink-400">{hint}</p>}
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
  onCommit,
  format,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
  /** Called when the user releases the slider (used for undo grouping). */
  onCommit?: () => void;
  format?: (v: number) => string;
  disabled?: boolean;
}) {
  const id = useId();
  const fill = ((value - min) / (max - min)) * 100;
  const [editing, setEditing] = useState<string | null>(null);
  const shown = format ? format(value) : `${Number.isInteger(step) ? Math.round(value) : value.toFixed(step < 0.1 ? 2 : 1)}${unit}`;
  return (
    <div className={`flex flex-col ${disabled ? 'opacity-50' : ''}`}>
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="label">
          {label}
        </label>
        <input
          aria-label={`${label} value`}
          className="w-16 rounded border border-transparent bg-transparent px-1 text-right text-xs tabular-nums text-ink-600 hover:border-ink-200 focus:border-accent-500 focus:outline-none dark:text-ink-300 dark:hover:border-ink-700"
          value={editing ?? shown}
          disabled={disabled}
          onFocus={() => setEditing(String(value))}
          onChange={(e) => setEditing(e.target.value)}
          onBlur={() => {
            const v = parseFloat(editing ?? '');
            if (Number.isFinite(v)) {
              onChange(Math.min(max, Math.max(min, v)));
              onCommit?.();
            }
            setEditing(null);
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </div>
      <input
        id={id}
        type="range"
        className="slider"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ ['--fill' as string]: `${fill}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
      />
    </div>
  );
}

export function Toggle({ label, checked, onChange, description }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; description?: ReactNode }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3">
      <span className="flex flex-col">
        <span className="text-sm">{label}</span>
        {description && <span className="text-[11px] text-ink-400">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent-500' : 'bg-ink-300 dark:bg-ink-700'}`}
      >
        <span className={`absolute top-0.5 left-0 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5.5' : 'translate-x-0.5'}`} />
      </button>
    </label>
  );
}

export function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  const hex = toHex(value);
  const [text, setText] = useState<string | null>(null);
  return (
    <Field label={label} htmlFor={id}>
      <div className="flex items-center gap-2">
        <input id={id} type="color" className="swatch" value={hex} onChange={(e) => onChange(e.target.value)} />
        <input
          className="input font-mono uppercase"
          value={text ?? hex}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (text && /^#?[0-9a-f]{6}$/i.test(text.trim())) onChange(`#${text.trim().replace('#', '')}`);
            setText(null);
          }}
          aria-label={`${label} hex`}
        />
      </div>
    </Field>
  );
}

export function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <select
        id={id}
        className="input pr-8"
        value={String(value)}
        onChange={(e) => {
          const opt = options.find((o) => String(o.value) === e.target.value);
          if (opt) onChange(opt.value);
        }}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function NumberInput({
  label,
  value,
  onChange,
  min = 0,
  max = 100000,
  suffix,
  placeholder,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  suffix?: string;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          className="input pr-10 tabular-nums"
          value={value || value === 0 ? (value === 0 && placeholder ? '' : value) : ''}
          placeholder={placeholder}
          min={min}
          max={max}
          onChange={(e) => {
            const v = e.target.value === '' ? 0 : Number(e.target.value);
            if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
          }}
        />
        {suffix && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-ink-400">{suffix}</span>}
      </div>
    </Field>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = 'md',
}: {
  value: T;
  options: { value: T; label: ReactNode; icon?: IconName; title?: string }[];
  onChange: (v: T) => void;
  label?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && <span className="label">{label}</span>}
      <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-ink-100 p-0.5 dark:bg-ink-900">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium ${size === 'sm' ? 'min-h-8' : 'min-h-9'} ${
              value === o.value ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-700 dark:text-white' : 'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'
            }`}
          >
            {o.icon && <Icon name={o.icon} size={16} />}
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Section({ title, icon, children, defaultOpen = true, right }: { title: string; icon?: IconName; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-ink-200 last:border-b-0 dark:border-ink-800">
      <div className="flex items-center">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-h-11 flex-1 items-center gap-2 px-4 text-left text-sm font-semibold" aria-expanded={open}>
          {icon && <Icon name={icon} size={17} className="text-ink-400" />}
          <span className="flex-1">{title}</span>
          <Icon name={open ? 'up' : 'down'} size={16} className="text-ink-400" />
        </button>
        {right && <div className="pr-3">{right}</div>}
      </div>
      {open && <div className="flex flex-col gap-4 px-4 pb-4">{children}</div>}
    </section>
  );
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div className="flex flex-col gap-1" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="h-2 overflow-hidden rounded-full bg-ink-200 dark:bg-ink-800">
        <div className="h-full rounded-full bg-accent-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'blue' | 'green' | 'amber' | 'red' }) {
  const tones = {
    neutral: 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300',
    blue: 'bg-accent-500/12 text-accent-600 dark:text-accent-300',
    green: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    red: 'bg-red-500/12 text-red-700 dark:text-red-300',
  };
  return <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}

export function IconButton({
  icon,
  label,
  onClick,
  disabled,
  active,
  className = '',
  size = 18,
}: {
  icon: IconName;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  className?: string;
  size?: number;
}) {
  return (
    <button
      type="button"
      className={`btn btn-icon ${active ? 'bg-accent-500/12 text-accent-600 dark:text-accent-300' : 'btn-ghost'} ${className}`}
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}

export function EmptyState({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-500/10 text-accent-500">
        <Icon name={icon} size={28} />
      </div>
      <h3 className="text-base font-semibold">{title}</h3>
      {children}
    </div>
  );
}
