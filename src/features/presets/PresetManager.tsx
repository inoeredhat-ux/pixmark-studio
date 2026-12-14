import { useRef, useState } from 'react';
import { Badge, EmptyState, Segmented } from '../../components/controls';
import { Icon } from '../../components/Icon';
import { confirmDialog, promptDialog } from '../../components/overlays';
import { formatLabel } from '../../image-engine/conversion/format';
import { toast, useApp } from '../../stores/appStore';
import { KIND_LABEL, KIND_TARGET, usePresets } from '../../stores/presetStore';
import type { Preset, PresetKind } from '../../types';
import { timeAgo } from '../../utils/format';

export function presetSummary(p: Preset): string {
  const parts: string[] = [];
  const d = p.data;
  if (d.layers?.length) {
    const text = d.layers.filter((l) => l.type === 'text').length;
    const logo = d.layers.length - text;
    if (text) parts.push(`${text} text layer${text > 1 ? 's' : ''}`);
    if (logo) parts.push(`${logo} logo${logo > 1 ? 's' : ''}`);
    if (d.layers.some((l) => l.tile.enabled)) parts.push('repeating');
  }
  if (d.resize && d.resize.mode !== 'none') {
    const r = d.resize;
    parts.push(r.mode === 'percent' ? `${r.percent}%` : r.mode === 'preset' ? `${r.width}×${r.height} ${r.fit}` : `max ${r.width || 'auto'}×${r.height || 'auto'}`);
  }
  if (d.output) parts.push(`${d.output.format === 'original' ? 'same format' : formatLabel(d.output.format)}${d.output.format !== 'png' ? ` q${d.output.quality}` : ''}`);
  return parts.join(' · ');
}

type Filter = 'all' | PresetKind;

export default function PresetManager() {
  const { presets, apply, edit, duplicate, remove, update, exportPresets, importFile } = usePresets();
  const navigate = useApp((s) => s.navigate);
  const [filter, setFilter] = useState<Filter>('all');
  const input = useRef<HTMLInputElement>(null);
  const list = presets.filter((p) => filter === 'all' || p.kind === filter);

  const newPreset = async (kind: PresetKind) => {
    usePresets.getState().stopEditing();
    navigate(kind === 'watermark' ? 'watermark' : KIND_TARGET[kind]);
    toast('info', 'Set up the tool, then press “Save as preset”.', 6000);
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-5 p-4 sm:p-8">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1">
            <h1 className="text-2xl font-semibold">Preset Manager</h1>
            <p className="mt-1 text-sm text-ink-500">Saved on this device (IndexedDB) and available offline. Apply a preset to one photo or a whole batch.</p>
          </div>
          <button className="btn btn-secondary" onClick={() => input.current?.click()}>
            <Icon name="upload" size={16} /> Import
          </button>
          <button className="btn btn-secondary" onClick={() => void exportPresets(list.map((p) => p.id))} disabled={!list.length}>
            <Icon name="download" size={16} /> Export {filter === 'all' ? 'all' : KIND_LABEL[filter].toLowerCase()}
          </button>
          <select
            className="input h-10 w-auto"
            value=""
            aria-label="New preset"
            onChange={(e) => e.target.value && void newPreset(e.target.value as PresetKind)}
          >
            <option value="">+ New preset…</option>
            {(Object.keys(KIND_LABEL) as PresetKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]} preset
              </option>
            ))}
          </select>
          <input
            ref={input}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const n = await importFile(f);
                toast('success', `Imported ${n} preset${n > 1 ? 's' : ''}.`);
              } catch (err) {
                toast('error', (err as Error).message);
              }
            }}
          />
        </div>

        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All (${presets.length})` },
            { value: 'watermark', label: 'Watermark' },
            { value: 'resize', label: 'Resize' },
            { value: 'compress', label: 'Compress' },
            { value: 'convert', label: 'Convert' },
          ]}
        />

        {!list.length ? (
          <div className="card">
            <EmptyState icon="presets" title="No presets here yet">
              <p className="max-w-sm text-sm text-ink-500">Open any tool, configure it, then choose “Save as preset”. You can also import a preset file.</p>
            </EmptyState>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {list.map((p) => (
              <li key={p.id} className="card flex flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate font-semibold" title={p.name}>
                        {p.name}
                      </h2>
                      <Badge tone="blue">{KIND_LABEL[p.kind]}</Badge>
                    </div>
                    {p.description && <p className="mt-0.5 text-sm text-ink-500">{p.description}</p>}
                    <p className="mt-1 text-xs text-ink-400">
                      {presetSummary(p)} · updated {timeAgo(p.updatedAt)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button className="btn btn-primary" onClick={() => void apply(p)} title={p.kind === 'watermark' ? 'Apply to a batch of photos' : 'Apply in the tool'}>
                    <Icon name="play" size={14} /> Apply{p.kind === 'watermark' ? ' to batch' : ''}
                  </button>
                  {p.kind === 'watermark' && (
                    <button className="btn btn-secondary" onClick={() => void apply(p, 'watermark')}>
                      Studio
                    </button>
                  )}
                  <button className="btn btn-secondary" onClick={() => void edit(p)} title="Open the settings in the tool and update this preset">
                    <Icon name="editor" size={14} /> Edit
                  </button>
                  <div className="flex-1" />
                  <button
                    className="btn btn-ghost btn-icon"
                    title="Rename"
                    aria-label={`Rename ${p.name}`}
                    onClick={async () => {
                      const name = await promptDialog({ title: 'Rename preset', initial: p.name, confirmLabel: 'Rename' });
                      if (!name) return;
                      const description = await promptDialog({ title: 'Description', initial: p.description || ' ', confirmLabel: 'Save', message: 'Optional short description.' });
                      await update({ ...p, name, description: description?.trim() ?? p.description });
                    }}
                  >
                    <Icon name="text" size={16} />
                  </button>
                  <button className="btn btn-ghost btn-icon" title="Duplicate" aria-label={`Duplicate ${p.name}`} onClick={() => void duplicate(p)}>
                    <Icon name="copy" size={16} />
                  </button>
                  <button className="btn btn-ghost btn-icon" title="Export" aria-label={`Export ${p.name}`} onClick={() => void exportPresets([p.id])}>
                    <Icon name="download" size={16} />
                  </button>
                  <button
                    className="btn btn-ghost btn-icon text-red-500"
                    title="Delete"
                    aria-label={`Delete ${p.name}`}
                    onClick={async () => {
                      if (await confirmDialog({ title: 'Delete preset?', message: `“${p.name}” will be permanently removed from this device.`, confirmLabel: 'Delete', danger: true })) {
                        await remove(p.id);
                        toast('success', 'Preset deleted.');
                      }
                    }}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
