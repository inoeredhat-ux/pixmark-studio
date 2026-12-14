import { useState } from 'react';
import { CompareView } from '../../components/CompareView';
import { NumberInput, Section, Toggle } from '../../components/controls';
import { PreviewFrame, ToolLayout } from '../../components/ToolLayout';
import { useObjectUrl } from '../../hooks/useDebounced';
import { useLiveResult } from '../../hooks/useLiveResult';
import { formatLabel } from '../../image-engine/conversion/format';
import { queues } from '../../stores/queueStore';
import { useCompressTool } from '../../stores/toolStores';
import { formatBytes, savedPercent } from '../../utils/format';
import { BatchQueue } from '../export/BatchQueue';
import { FileNameSettings, OutputSettings } from '../export/OutputSettings';
import { PresetActions } from '../presets/PresetActions';

const store = queues.compress;

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="flex flex-col">
      <span className="text-[11px] text-ink-400">{label}</span>
      <span className={`text-sm font-semibold tabular-nums ${tone === 'good' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'bad' ? 'text-amber-600' : ''}`}>{value}</span>
    </div>
  );
}

export default function Compressor() {
  const { resize, output, setResize, setOutput } = useCompressTool();
  const items = store((s) => s.items);
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = items.find((i) => i.id === activeId) ?? items[0] ?? null;
  const live = useLiveResult(active?.file ?? null, { resize, output });
  const beforeUrl = useObjectUrl(active?.file);
  const limit = resize.mode === 'pixels';

  const job = () => {
    const s = useCompressTool.getState();
    return { pipeline: { resize: s.resize, output: s.output }, assets: [] };
  };

  const r = live.result;
  const pct = r ? savedPercent(r.originalSize, r.outputSize) : 0;

  return (
    <ToolLayout
      title="Image Compressor"
      subtitle="Shrink JPG, PNG and WebP files locally. Sizes shown are measured from the real encoded output."
      queueCount={items.length}
      headerActions={<PresetActions kind="compress" getData={() => ({ resize: useCompressTool.getState().resize, output: useCompressTool.getState().output })} />}
      preview={
        <PreviewFrame
          footer={
            active ? (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                <Stat label="Original" value={formatBytes(active.size)} />
                <Stat label="Compressed" value={live.loading ? '…' : r ? formatBytes(r.outputSize) : '—'} />
                <Stat label="Saved" value={live.loading || !r ? '…' : `${pct}%`} tone={pct > 0 ? 'good' : 'bad'} />
                <Stat label="Format" value={r ? formatLabel(r.format) : '—'} />
                {r && <Stat label="Quality used" value={r.passthrough ? 'original kept' : String(r.qualityUsed)} />}
                {r?.targetMet != null && <Stat label="Target" value={r.targetMet ? 'met (verified)' : 'not reachable'} tone={r.targetMet ? 'good' : 'bad'} />}
                {live.error && <span className="text-red-600">{live.error}</span>}
              </div>
            ) : undefined
          }
        >
          {active && beforeUrl ? (
            <CompareView
              before={<img src={beforeUrl} alt="Original" className="h-full w-full object-contain" />}
              after={
                live.url ? (
                  <img src={live.url} alt="Compressed" className="h-full w-full object-contain" />
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-ink-400">Compressing…</div>
                )
              }
              beforeLabel={`Original · ${formatBytes(active.size)}`}
              afterLabel={r ? `${formatLabel(r.format)} · ${formatBytes(r.outputSize)}` : 'Compressed'}
            />
          ) : (
            <p className="text-sm text-ink-400">Add photos to compare before and after.</p>
          )}
        </PreviewFrame>
      }
      queue={<BatchQueue store={store} job={job} tool="compress" processLabel="Compress" activeId={active?.id} onActivate={setActiveId} />}
      panel={
        <>
          <Section title="Compression" icon="compress">
            <OutputSettings output={output} onChange={setOutput} showTarget showOriginal />
            <Toggle
              label="Never make files bigger"
              description="If the result is larger than the original (same format), keep the original."
              checked={output.keepSmaller}
              onChange={(keepSmaller) => setOutput({ keepSmaller })}
            />
          </Section>
          <Section title="Dimensions" icon="resize" defaultOpen={limit}>
            <Toggle
              label="Limit maximum width"
              description="Downscaling large photos saves the most space."
              checked={limit}
              onChange={(v) => setResize(v ? { mode: 'pixels', width: resize.width || 1920, height: 0, keepAspect: true, allowUpscale: false } : { mode: 'none' })}
            />
            {limit && <NumberInput label="Max width" value={resize.width} max={16384} suffix="px" onChange={(width) => setResize({ width })} />}
          </Section>
          <Section title="File names" icon="file" defaultOpen={false}>
            <FileNameSettings />
          </Section>
        </>
      }
    />
  );
}
