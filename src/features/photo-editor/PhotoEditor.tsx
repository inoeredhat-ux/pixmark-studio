import { useEffect, useMemo, useRef, useState } from 'react';
import { CompareView } from '../../components/CompareView';
import { Section, Slider, Toggle } from '../../components/controls';
import { DropZone } from '../../components/DropZone';
import { Icon, type IconName } from '../../components/Icon';
import { BottomSheet } from '../../components/overlays';
import { useElementSize } from '../../hooks/useDebounced';
import { formatLabel } from '../../image-engine/conversion/format';
import { editGeometry, orientedSize } from '../../image-engine/crop/geometry';
import { defaultAdjustments } from '../../image-engine/defaults';
import { FILTERS } from '../../image-engine/filters/adjust';
import type { Adjustments, EditOps, Rect } from '../../image-engine/types';
import { createSamplePhoto } from '../../services/sampleAssets';
import { saveFilePickerSupported } from '../../services/save';
import { toast } from '../../stores/appStore';
import { useEditor } from '../../stores/editorStore';
import { useRecents } from '../../stores/recentsStore';
import { formatBytes } from '../../utils/format';
import { renderOriginal, resultFileName, saveBlobWithPreference } from '../export/exportService';
import { FileNameSettings, OutputSettings } from '../export/OutputSettings';
import { CropOverlay } from './CropOverlay';
import { filterThumb, renderEditPreview } from './render';

type Tab = 'crop' | 'adjust' | 'filters' | 'export';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'crop', label: 'Crop', icon: 'crop' },
  { id: 'adjust', label: 'Adjust', icon: 'sliders' },
  { id: 'filters', label: 'Filters', icon: 'palette' },
  { id: 'export', label: 'Export', icon: 'download' },
];

const ASPECTS: { label: string; value: string }[] = [
  { label: 'Free', value: 'free' },
  { label: 'Original', value: 'orig' },
  { label: '1:1', value: '1' },
  { label: '4:5', value: '0.8' },
  { label: '3:2', value: '1.5' },
  { label: '16:9', value: '1.7778' },
  { label: '9:16', value: '0.5625' },
];

function change(update: (o: EditOps) => EditOps, transient = false) {
  useEditor.getState().change(update, transient);
}
function setAdjust(patch: Partial<Adjustments>, transient = true) {
  change((o) => ({ ...o, adjust: { ...o.adjust, ...patch } }), transient);
}
const commit = () => useEditor.getState().commit();

/* ---------- panels ---------- */

function CropPanel({ cropping, setCropping, aspect, setAspect }: { cropping: boolean; setCropping: (v: boolean) => void; aspect: string; setAspect: (v: string) => void }) {
  const ops = useEditor((s) => s.ops);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-4 gap-2">
        <button className="btn btn-secondary flex-col gap-1 py-2 text-[11px]" onClick={() => change((o) => ({ ...o, rotate90: (((o.rotate90 + 270) % 360) as EditOps['rotate90']), crop: null }))} title="Rotate left 90°">
          <Icon name="rotateLeft" /> Left
        </button>
        <button className="btn btn-secondary flex-col gap-1 py-2 text-[11px]" onClick={() => change((o) => ({ ...o, rotate90: (((o.rotate90 + 90) % 360) as EditOps['rotate90']), crop: null }))} title="Rotate right 90°">
          <Icon name="rotateRight" /> Right
        </button>
        <button className={`btn flex-col gap-1 py-2 text-[11px] ${ops.flipH ? 'btn-primary' : 'btn-secondary'}`} onClick={() => change((o) => ({ ...o, flipH: !o.flipH }))} aria-pressed={ops.flipH}>
          <Icon name="flipH" /> Flip H
        </button>
        <button className={`btn flex-col gap-1 py-2 text-[11px] ${ops.flipV ? 'btn-primary' : 'btn-secondary'}`} onClick={() => change((o) => ({ ...o, flipV: !o.flipV }))} aria-pressed={ops.flipV}>
          <Icon name="flipV" /> Flip V
        </button>
      </div>
      <Slider label="Straighten (free rotation)" value={ops.angle} min={-45} max={45} step={0.5} unit="°" onChange={(angle) => change((o) => ({ ...o, angle }), true)} onCommit={commit} />
      <div className="flex flex-col gap-2">
        <span className="label">Crop</span>
        <div className="flex flex-wrap gap-1.5">
          {ASPECTS.map((a) => (
            <button key={a.value} onClick={() => setAspect(a.value)} className={`btn min-h-9 px-2.5 text-xs ${aspect === a.value ? 'btn-primary' : 'btn-secondary'}`}>
              {a.label}
            </button>
          ))}
        </div>
        {cropping ? (
          <p className="text-[11px] text-ink-400">Drag the frame or its handles on the image, then press Apply crop.</p>
        ) : (
          <div className="flex gap-2">
            <button className="btn btn-primary flex-1" onClick={() => setCropping(true)}>
              <Icon name="crop" size={16} /> {ops.crop ? 'Adjust crop' : 'Start cropping'}
            </button>
            {ops.crop && (
              <button className="btn btn-secondary" onClick={() => change((o) => ({ ...o, crop: null }))}>
                Remove crop
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function AdjustPanel() {
  const a = useEditor((s) => s.ops.adjust);
  return (
    <div className="flex flex-col gap-3">
      <Slider label="Brightness" value={a.brightness} min={-100} max={100} onChange={(brightness) => setAdjust({ brightness })} onCommit={commit} />
      <Slider label="Contrast" value={a.contrast} min={-100} max={100} onChange={(contrast) => setAdjust({ contrast })} onCommit={commit} />
      <Slider label="Saturation" value={a.saturation} min={-100} max={100} onChange={(saturation) => setAdjust({ saturation })} onCommit={commit} />
      <Slider label="Sharpness" value={a.sharpness} min={0} max={100} onChange={(sharpness) => setAdjust({ sharpness })} onCommit={commit} />
      <Toggle label="Grayscale" checked={a.grayscale} onChange={(grayscale) => setAdjust({ grayscale }, false)} />
      <button
        className="btn btn-ghost self-start"
        onClick={() => change((o) => ({ ...o, adjust: { ...defaultAdjustments(), filter: o.adjust.filter, filterStrength: o.adjust.filterStrength } }))}
      >
        <Icon name="refresh" size={16} /> Reset adjustments
      </button>
    </div>
  );
}

function FiltersPanel() {
  const source = useEditor((s) => s.source);
  const a = useEditor((s) => s.ops.adjust);
  const thumbs = useMemo(() => {
    if (!source) return {};
    const out: Record<string, string> = {};
    for (const f of FILTERS) out[f.id] = filterThumb(source.preview, { ...defaultAdjustments(), filter: f.id });
    return out;
  }, [source]);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-4 gap-2">
        {FILTERS.map((f) => (
          <button key={f.id} onClick={() => setAdjust({ filter: f.id }, false)} className="flex flex-col items-center gap-1 text-[11px] font-medium" aria-pressed={a.filter === f.id}>
            <span className={`block aspect-square w-full overflow-hidden rounded-lg border-2 ${a.filter === f.id ? 'border-accent-500' : 'border-transparent'}`}>
              {thumbs[f.id] && <img src={thumbs[f.id]} alt="" className="h-full w-full object-cover" />}
            </span>
            {f.label}
          </button>
        ))}
      </div>
      {a.filter !== 'none' && <Slider label="Filter strength" value={a.filterStrength} min={0} max={100} unit="%" onChange={(filterStrength) => setAdjust({ filterStrength })} onCommit={commit} />}
    </div>
  );
}

function EditorExport({ onExport, busy }: { onExport: (picker: boolean) => void; busy: boolean }) {
  const { output, setOutput } = useEditor();
  return (
    <div className="flex flex-col gap-4">
      <OutputSettings output={output} onChange={setOutput} />
      <FileNameSettings />
      <div className="flex gap-2">
        <button className="btn btn-primary flex-1" onClick={() => onExport(false)} disabled={busy}>
          <Icon name="download" size={16} /> {busy ? 'Rendering…' : 'Export full resolution'}
        </button>
        {saveFilePickerSupported() && (
          <button className="btn btn-secondary" onClick={() => onExport(true)} disabled={busy}>
            Save as…
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------- page ---------- */

export default function PhotoEditor() {
  const { source, loading, ops, past, future, load, close, undo, redo, reset } = useEditor();
  const [tab, setTab] = useState<Tab | null>(null);
  const [compare, setCompare] = useState(false);
  const [holdOriginal, setHoldOriginal] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [aspect, setAspect] = useState('free');
  const [draft, setDraft] = useState<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  const [busy, setBusy] = useState(false);
  const after = useRef<HTMLCanvasElement>(null);
  const before = useRef<HTMLCanvasElement>(null);
  const [boxRef, box] = useElementSize<HTMLDivElement>();
  const raf = useRef(0);

  // Keyboard shortcuts: undo / redo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // Start cropping from the current crop.
  useEffect(() => {
    if (cropping) setDraft(ops.crop ?? { x: 0, y: 0, w: 1, h: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cropping]);

  // Aspect maths uses the full-resolution size so exported crops hit exact ratios.
  const frame = source ? orientedSize(source.width, source.height, ops.rotate90) : { w: 1, h: 1 };
  const aspectValue = aspect === 'free' ? null : aspect === 'orig' ? frame.w / frame.h : Number(aspect);

  // Snap the draft crop to a newly chosen aspect ratio.
  useEffect(() => {
    if (!cropping || !aspectValue) return;
    setDraft((d) => {
      const k = aspectValue * (frame.h / frame.w);
      let w = d.w;
      let h = w / k;
      if (h > 1) {
        h = 1;
        w = h * k;
      }
      if (w > 1) {
        w = 1;
        h = w / k;
      }
      const cx = d.x + d.w / 2;
      const cy = d.y + d.h / 2;
      return { x: Math.min(1 - w, Math.max(0, cx - w / 2)), y: Math.min(1 - h, Math.max(0, cy - h / 2)), w, h };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspect, cropping]);

  // Debounced (one per frame) preview rendering from the proxy.
  useEffect(() => {
    if (!source) return;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      if (after.current) renderEditPreview(after.current, source.preview, ops, { applyCrop: !cropping, applyAdjust: !holdOriginal });
      if (compare && before.current) renderEditPreview(before.current, source.preview, ops, { applyCrop: !cropping, applyAdjust: false });
    });
    return () => cancelAnimationFrame(raf.current);
  }, [source, ops, cropping, compare, holdOriginal]);

  const open = async (files: File[]) => {
    if (!files[0]) return;
    if (await load(files[0])) {
      const s = useEditor.getState();
      const id = await useRecents.getState().touchProject(null, 'editor', s.source!, { edit: s.ops });
      s.setProjectId(id);
    }
  };

  const doExport = async (picker: boolean) => {
    const s = useEditor.getState();
    if (!s.source) return;
    s.commit();
    setBusy(true);
    try {
      const r = await renderOriginal(s.source.file, { edit: s.ops, output: s.output });
      await saveBlobWithPreference(r.blob, resultFileName(s.source.name, 0, r), 'editor', r, picker ? 'picker' : 'auto');
      r.warnings.filter((w) => !/preserved|No changes/.test(w)).forEach((w) => toast('warning', w));
      const id = await useRecents.getState().touchProject(s.projectId, 'editor', s.source, { edit: s.ops });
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
            <h1 className="text-2xl font-semibold">Photo Editor</h1>
            <p className="mt-1 text-sm text-ink-500">Crop, rotate, flip, adjust colours and apply filters. Edits are non-destructive and rendered once from the original on export.</p>
          </div>
          <DropZone onFiles={open} multiple={false} title={loading ? 'Opening…' : 'Open a photo to edit'}>
            <button className="btn btn-secondary" onClick={async () => open([await createSamplePhoto(1)])}>
              <Icon name="sparkle" size={18} /> Try a sample photo
            </button>
          </DropZone>
        </div>
      </div>
    );
  }

  // Output geometry (for the info line) computed from the full-resolution size.
  const outGeom = editGeometry(source.width, source.height, ops);
  const previewGeom = editGeometry(source.previewW, source.previewH, cropping ? { ...ops, crop: null } : ops);
  const scale = box.width && box.height ? Math.min(box.width / previewGeom.outW, box.height / previewGeom.outH) : 0;
  const cssW = Math.max(1, Math.floor(previewGeom.outW * scale));
  const cssH = Math.max(1, Math.floor(previewGeom.outH * scale));

  const panelFor = (t: Tab) =>
    t === 'crop' ? (
      <CropPanel cropping={cropping} setCropping={setCropping} aspect={aspect} setAspect={setAspect} />
    ) : t === 'adjust' ? (
      <AdjustPanel />
    ) : t === 'filters' ? (
      <FiltersPanel />
    ) : (
      <EditorExport onExport={doExport} busy={busy} />
    );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-ink-200 bg-white px-3 py-2 dark:border-ink-800 dark:bg-ink-850">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{source.name}</div>
          <div className="truncate text-xs text-ink-500 tabular-nums">
            {source.width}×{source.height} → {outGeom.outW}×{outGeom.outH} · {formatBytes(source.size)}
            {source.format ? ` · ${formatLabel(source.format)}` : ''}
          </div>
        </div>
        <button className="btn btn-ghost btn-icon" onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)" aria-label="Undo">
          <Icon name="undo" />
        </button>
        <button className="btn btn-ghost btn-icon" onClick={redo} disabled={!future.length} title="Redo (Ctrl+Y)" aria-label="Redo">
          <Icon name="redo" />
        </button>
        <button className={`btn btn-icon ${compare ? 'bg-accent-500/12 text-accent-600' : 'btn-ghost'}`} onClick={() => setCompare(!compare)} disabled={cropping} title="Before / after" aria-pressed={compare} aria-label="Before and after comparison">
          <Icon name="compare" />
        </button>
        <button
          className="btn btn-ghost hidden sm:inline-flex"
          onPointerDown={() => setHoldOriginal(true)}
          onPointerUp={() => setHoldOriginal(false)}
          onPointerLeave={() => setHoldOriginal(false)}
          title="Hold to see the photo without colour adjustments"
        >
          <Icon name="eye" size={16} /> Hold
        </button>
        <button className="btn btn-ghost" onClick={reset} title="Reset all edits">
          Reset
        </button>
        <label className="btn btn-ghost btn-icon cursor-pointer" title="Open another photo" aria-label="Open another photo">
          <Icon name="image" />
          <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; void open(f); }} />
        </label>
        <button className="btn btn-ghost btn-icon" onClick={close} title="Close photo" aria-label="Close photo">
          <Icon name="x" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col bg-ink-100 dark:bg-ink-950">
          <div ref={boxRef} className="relative m-3 flex min-h-0 flex-1 items-center justify-center sm:m-5">
            {compare && !cropping ? (
              <CompareView
                before={<canvas ref={before} className="h-full w-full object-contain" />}
                after={<canvas ref={after} className="h-full w-full object-contain" />}
                beforeLabel="Before"
                afterLabel="After"
              />
            ) : (
              <div className="relative" style={{ width: cssW, height: cssH }}>
                <canvas ref={after} className="checker h-full w-full shadow-lg" />
                {cropping && <CropOverlay rect={draft} onChange={setDraft} frameW={frame.w} frameH={frame.h} aspect={aspectValue} />}
              </div>
            )}
          </div>
          {cropping && (
            <div className="flex items-center justify-center gap-2 border-t border-ink-200 bg-white px-3 py-2 dark:border-ink-800 dark:bg-ink-850">
              <span className="mr-auto text-xs text-ink-500 tabular-nums">
                {Math.round(draft.w * frame.w)} × {Math.round(draft.h * frame.h)} px
              </span>
              <button className="btn btn-secondary" onClick={() => setCropping(false)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  const full = draft.x <= 0.0005 && draft.y <= 0.0005 && draft.w >= 0.999 && draft.h >= 0.999;
                  change((o) => ({ ...o, crop: full ? null : draft }));
                  setCropping(false);
                }}
              >
                <Icon name="check" size={16} /> Apply crop
              </button>
            </div>
          )}
          <div className="hidden items-center gap-3 border-t border-ink-200 bg-white px-4 py-2.5 lg:flex dark:border-ink-800 dark:bg-ink-850">
            <span className="flex-1 text-xs text-ink-500">Editing a {source.previewW}px preview · the export is rendered once from the full-resolution original.</span>
            <button className="btn btn-primary" onClick={() => void doExport(false)} disabled={busy}>
              <Icon name="download" size={16} /> {busy ? 'Rendering…' : 'Export'}
            </button>
          </div>
        </div>
        <aside className="scroll-thin hidden w-[340px] shrink-0 overflow-y-auto border-l border-ink-200 bg-white lg:block dark:border-ink-800 dark:bg-ink-850">
          <Section title="Crop & rotate" icon="crop">
            <CropPanel cropping={cropping} setCropping={setCropping} aspect={aspect} setAspect={setAspect} />
          </Section>
          <Section title="Adjust" icon="sliders">
            <AdjustPanel />
          </Section>
          <Section title="Filters" icon="palette">
            <FiltersPanel />
          </Section>
          <Section title="Export" icon="download" defaultOpen={false}>
            <EditorExport onExport={doExport} busy={busy} />
          </Section>
        </aside>
      </div>

      <div className="grid h-14 shrink-0 grid-cols-4 border-t border-ink-200 bg-white lg:hidden dark:border-ink-800 dark:bg-ink-850">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(tab === t.id ? null : t.id)} className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${tab === t.id ? 'text-accent-500' : 'text-ink-500'}`} aria-pressed={tab === t.id}>
            <Icon name={t.icon} size={20} />
            {t.label}
          </button>
        ))}
      </div>
      <BottomSheet open={!!tab} onClose={() => setTab(null)} title={TABS.find((t) => t.id === tab)?.label ?? ''} offset={56}>
        <div className="p-4">{tab && panelFor(tab)}</div>
      </BottomSheet>
    </div>
  );
}
