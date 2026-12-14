import { useEffect, useMemo, useState } from 'react';
import { Section } from '../../components/controls';
import { DropZone } from '../../components/DropZone';
import { Icon, type IconName } from '../../components/Icon';
import { BottomSheet } from '../../components/overlays';
import { formatLabel } from '../../image-engine/conversion/format';
import { createSamplePhoto } from '../../services/sampleAssets';
import { canShareFiles, saveFilePickerSupported, shareFiles } from '../../services/save';
import { toast, useApp } from '../../stores/appStore';
import { queues } from '../../stores/queueStore';
import { useRecents } from '../../stores/recentsStore';
import { useWatermark } from '../../stores/watermarkStore';
import { formatBytes } from '../../utils/format';
import { renderOriginal, resultFileName, saveBlobWithPreference } from '../export/exportService';
import { FileNameSettings, OutputSettings } from '../export/OutputSettings';
import { PresetActions } from '../presets/PresetActions';
import { LayersPanel, PositionPanel, RepeatPanel, StylePanel } from './panels';
import { WatermarkCanvas } from './WatermarkCanvas';

type Tab = 'layers' | 'style' | 'position' | 'repeat' | 'export';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'layers', label: 'Layers', icon: 'layers' },
  { id: 'style', label: 'Style', icon: 'palette' },
  { id: 'position', label: 'Position', icon: 'move' },
  { id: 'repeat', label: 'Repeat', icon: 'tile' },
  { id: 'export', label: 'Export', icon: 'download' },
];

function ExportPanel({ onExport, busy }: { onExport: (mode: 'auto' | 'picker' | 'share') => void; busy: boolean }) {
  const { output, setOutput } = useWatermark();
  const share = typeof navigator !== 'undefined' && !!navigator.canShare;
  return (
    <div className="flex flex-col gap-4">
      <OutputSettings output={output} onChange={setOutput} />
      <FileNameSettings />
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary flex-1" onClick={() => onExport('auto')} disabled={busy}>
          <Icon name="download" size={16} /> {busy ? 'Rendering…' : 'Export full resolution'}
        </button>
        {saveFilePickerSupported() && (
          <button className="btn btn-secondary" onClick={() => onExport('picker')} disabled={busy}>
            <Icon name="folder" size={16} /> Save as…
          </button>
        )}
        {share && (
          <button className="btn btn-secondary" onClick={() => onExport('share')} disabled={busy}>
            <Icon name="share" size={16} /> Share
          </button>
        )}
      </div>
    </div>
  );
}

export default function WatermarkStudio() {
  const { source, loading, layers, selectedId, assets, loadImage, clearImage, select, updateLayer, output } = useWatermark();
  const navigate = useApp((s) => s.navigate);
  const [tab, setTab] = useState<Tab | null>(null);
  const [busy, setBusy] = useState(false);
  const assetMap = useMemo(() => useWatermark.getState().assetMap(), [assets]); // eslint-disable-line react-hooks/exhaustive-deps

  // Make sure logos referenced by restored layers are decoded.
  useEffect(() => {
    void useWatermark.getState().ensureAssets(layers.filter((l) => l.type === 'logo').map((l) => (l as { assetId: string }).assetId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const open = async (files: File[]) => {
    if (!files.length) return;
    if (files.length > 1) {
      await queues.batch.getState().addFiles(files);
      toast('info', `${files.length} photos added to Batch Watermark with this design.`);
      navigate('batch');
      return;
    }
    if (await loadImage(files[0])) {
      const s = useWatermark.getState();
      const id = await useRecents.getState().touchProject(null, 'watermark', s.source!, { layers: s.layers });
      s.setProjectId(id);
    }
  };

  const doExport = async (mode: 'auto' | 'picker' | 'share') => {
    const s = useWatermark.getState();
    if (!s.source) return;
    setBusy(true);
    try {
      const r = await renderOriginal(s.source.file, { watermark: s.layers, output: s.output }, s.assetBlobs());
      const name = resultFileName(s.source.name, 0, r);
      if (mode === 'share') {
        const file = new File([r.blob], name, { type: r.blob.type });
        if (canShareFiles([file])) await shareFiles([file]);
        else toast('info', 'Sharing is not supported here; the file was downloaded instead.');
        if (!canShareFiles([file])) await saveBlobWithPreference(r.blob, name, 'watermark', r);
      } else {
        await saveBlobWithPreference(r.blob, name, 'watermark', r, mode === 'picker' ? 'picker' : 'auto');
      }
      r.warnings.filter((w) => !/preserved|No changes/.test(w)).forEach((w) => toast('warning', w));
      const id = await useRecents.getState().touchProject(s.projectId, 'watermark', s.source, { layers: s.layers });
      s.setProjectId(id);
    } catch (e) {
      toast('error', `Export failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  if (!source) {
    return (
      <div className="h-full overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-5 p-4 sm:p-8">
          <div>
            <h1 className="text-2xl font-semibold">Watermark Studio</h1>
            <p className="mt-1 text-sm text-ink-500">Design text and logo watermarks with a live preview, then export at full resolution or apply the same design to a whole batch.</p>
          </div>
          <DropZone onFiles={open} multiple title={loading ? 'Opening…' : 'Open a photo to start'} subtitle="Drop one photo to design, or several to go straight to batch mode.">
            <button className="btn btn-secondary" onClick={async () => open([await createSamplePhoto()])}>
              <Icon name="sparkle" size={18} /> Try a sample photo
            </button>
          </DropZone>
          <div className="card p-4">
            <h2 className="mb-2 text-sm font-semibold">Current watermark design ({layers.length} layer{layers.length === 1 ? '' : 's'})</h2>
            <LayersPanel />
          </div>
        </div>
      </div>
    );
  }

  const panelFor = (t: Tab) => {
    switch (t) {
      case 'layers':
        return <LayersPanel />;
      case 'style':
        return <StylePanel />;
      case 'position':
        return <PositionPanel />;
      case 'repeat':
        return <RepeatPanel />;
      case 'export':
        return <ExportPanel onExport={doExport} busy={busy} />;
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Top bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-200 bg-white px-3 py-2 dark:border-ink-800 dark:bg-ink-850">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold" title={source.name}>
            {source.name}
          </div>
          <div className="truncate text-xs text-ink-500">
            {source.width}×{source.height} · {formatBytes(source.size)} · {source.format ? formatLabel(source.format) : ''} · preview at {source.previewW}px, export at full size
          </div>
        </div>
        <div className="hidden lg:block">
          <PresetActions kind="watermark" getData={() => ({ layers: useWatermark.getState().layers, output: useWatermark.getState().output })} />
        </div>
        <button className="btn btn-secondary" onClick={() => navigate('batch')} title="Use this watermark on many photos">
          <Icon name="batch" size={16} /> <span className="hidden sm:inline">Apply to batch</span>
        </button>
        <label className="btn btn-ghost cursor-pointer" title="Open another photo">
          <Icon name="image" size={16} /> <span className="hidden sm:inline">Change</span>
          <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; void open(f); }} />
        </label>
        <button className="btn btn-ghost btn-icon" onClick={clearImage} title="Close photo" aria-label="Close photo">
          <Icon name="x" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 flex-col bg-ink-100 dark:bg-ink-950">
          <div className="relative min-h-0 flex-1">
            <WatermarkCanvas
              bitmap={source.preview}
              layers={layers}
              assets={assetMap}
              selectedId={selectedId}
              onSelect={select}
              onMove={(id, p) => {
                const l = useWatermark.getState().layers.find((x) => x.id === id);
                if (l) updateLayer(id, { position: { ...l.position, custom: p } });
              }}
            />
          </div>
          {/* Desktop bottom export bar */}
          <div className="hidden items-center gap-3 border-t border-ink-200 bg-white px-4 py-2.5 lg:flex dark:border-ink-800 dark:bg-ink-850">
            <span className="flex-1 text-xs text-ink-500">
              Output: {output.format === 'original' ? 'same format' : formatLabel(output.format)}, quality {output.quality} · {layers.filter((l) => l.visible).length} visible layer(s)
            </span>
            {saveFilePickerSupported() && (
              <button className="btn btn-secondary" onClick={() => void doExport('picker')} disabled={busy}>
                <Icon name="folder" size={16} /> Save as…
              </button>
            )}
            <button className="btn btn-primary" onClick={() => void doExport('auto')} disabled={busy}>
              <Icon name="download" size={16} /> {busy ? 'Rendering…' : 'Export'}
            </button>
          </div>
        </div>

        {/* Desktop properties panel */}
        <aside className="scroll-thin hidden w-[340px] shrink-0 overflow-y-auto border-l border-ink-200 bg-white lg:block dark:border-ink-800 dark:bg-ink-850">
          <Section title="Layers" icon="layers">
            <LayersPanel />
          </Section>
          <Section title="Style" icon="palette">
            <StylePanel />
          </Section>
          <Section title="Position" icon="move">
            <PositionPanel />
          </Section>
          <Section title="Repeat pattern" icon="tile" defaultOpen={false}>
            <RepeatPanel />
          </Section>
          <Section title="Export" icon="download" defaultOpen={false}>
            <ExportPanel onExport={doExport} busy={busy} />
          </Section>
        </aside>
      </div>

      {/* Mobile bottom toolbar */}
      <div className="grid h-14 shrink-0 grid-cols-5 border-t border-ink-200 bg-white lg:hidden dark:border-ink-800 dark:bg-ink-850">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(tab === t.id ? null : t.id)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${tab === t.id ? 'text-accent-500' : 'text-ink-500'}`}
            aria-pressed={tab === t.id}
          >
            <Icon name={t.icon} size={20} />
            {t.label}
          </button>
        ))}
      </div>
      <BottomSheet open={!!tab} onClose={() => setTab(null)} title={TABS.find((t) => t.id === tab)?.label ?? ''} offset={56}>
        <div className="p-4">
          {tab && panelFor(tab)}
          {tab === 'export' && (
            <div className="mt-4 border-t border-ink-200 pt-4 dark:border-ink-800">
              <PresetActions kind="watermark" getData={() => ({ layers: useWatermark.getState().layers, output: useWatermark.getState().output })} />
            </div>
          )}
        </div>
      </BottomSheet>
    </div>
  );
}
