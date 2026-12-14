import { Icon } from '../../components/Icon';
import { promptDialog } from '../../components/overlays';
import { toast, useApp } from '../../stores/appStore';
import { KIND_LABEL, usePresets } from '../../stores/presetStore';
import type { PresetData, PresetKind } from '../../types';

/** "Save as preset" / "Update preset" buttons for any tool. */
export function PresetActions({ kind, getData, compact }: { kind: PresetKind; getData: () => PresetData; compact?: boolean }) {
  const { editing, presets, create, update, stopEditing } = usePresets();
  const editingPreset = editing?.kind === kind ? presets.find((p) => p.id === editing.id) : undefined;
  const presetsOfKind = presets.filter((p) => p.kind === kind);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {presetsOfKind.length > 0 && (
        <select
          className="input h-10 w-auto max-w-[180px]"
          aria-label="Apply a preset"
          value=""
          onChange={(e) => {
            const p = presets.find((x) => x.id === e.target.value);
            // Stay on the current screen when applying from inside a tool.
            if (p) void usePresets.getState().apply(p, useApp.getState().route);
          }}
        >
          <option value="">Apply preset…</option>
          {presetsOfKind.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      {editingPreset && (
        <button
          className="btn btn-primary"
          onClick={async () => {
            await update({ ...editingPreset, data: structuredClone(getData()) });
            toast('success', `Preset “${editingPreset.name}” updated.`);
            stopEditing();
          }}
        >
          <Icon name="check" size={16} /> Update “{editingPreset.name.slice(0, 18)}”
        </button>
      )}
      <button
        className="btn btn-secondary"
        onClick={async () => {
          const name = await promptDialog({ title: `Save ${KIND_LABEL[kind].toLowerCase()} preset`, message: 'Presets are stored on this device and work offline.', placeholder: 'e.g. Company Logo Watermark', confirmLabel: 'Save preset' });
          if (name) await create(name, kind, getData());
        }}
      >
        <Icon name="presets" size={16} /> {compact ? 'Save' : 'Save as preset'}
      </button>
    </div>
  );
}
