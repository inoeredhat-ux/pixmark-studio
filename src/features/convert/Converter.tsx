import { useMemo, useState } from 'react';
import { ColorInput, Section, Segmented, Slider } from '../../components/controls';
import { Icon } from '../../components/Icon';
import { PreviewFrame, ToolLayout } from '../../components/ToolLayout';
import { useLiveResult } from '../../hooks/useLiveResult';
import { formatLabel, mayHaveAlpha } from '../../image-engine/conversion/format';
import type { ImageFormat } from '../../image-engine/types';
import { queues } from '../../stores/queueStore';
import { useConvertTool } from '../../stores/toolStores';
import { formatBytes } from '../../utils/format';
import { BatchQueue } from '../export/BatchQueue';
import { FileNameSettings } from '../export/OutputSettings';
import { PresetActions } from '../presets/PresetActions';

const store = queues.convert;

const ROUTES: [string, string][] = [
  ['JPG', 'PNG'],
  ['PNG', 'JPG'],
  ['JPG', 'WebP'],
  ['PNG', 'WebP'],
  ['WebP', 'JPG'],
  ['WebP', 'PNG'],
];

export default function Converter() {
  const { output, setOutput } = useConvertTool();
  const items = store((s) => s.items);
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = items.find((i) => i.id === activeId) ?? items[0] ?? null;
  const target = (output.format === 'original' ? 'webp' : output.format) as ImageFormat;
  const live = useLiveResult(active?.file ?? null, { output: { ...output, format: target } });

  const job = () => {
    const s = useConvertTool.getState();
    return { pipeline: { output: { ...s.output, format: s.output.format === 'original' ? 'webp' : s.output.format } }, assets: [] };
  };

  const alphaCandidates = useMemo(() => items.filter((i) => i.format && mayHaveAlpha(i.format)).length, [items]);
  const lostTransparency = items.filter((i) => i.result?.hadAlpha && i.result.format === 'jpeg').length;

  return (
    <ToolLayout
      title="Image Converter"
      subtitle="Convert between JPG, PNG and WebP. Transparency is preserved whenever the target supports it."
      queueCount={items.length}
      headerActions={<PresetActions kind="convert" getData={() => ({ output: useConvertTool.getState().output })} />}
      preview={
        <PreviewFrame
          footer={
            active
              ? live.result
                ? `${active.name}: ${formatLabel(live.result.inputFormat)} ${formatBytes(live.result.originalSize)} → ${formatLabel(live.result.format)} ${formatBytes(live.result.outputSize)}${live.result.hadAlpha ? (live.result.format === 'jpeg' ? ' · transparency flattened' : ' · transparency preserved') : ''}`
                : live.loading
                  ? 'Converting preview…'
                  : live.error ?? ''
              : undefined
          }
        >
          {live.url ? (
            <img src={live.url} alt="Converted preview" className="checker max-h-full max-w-full object-contain shadow-lg" />
          ) : (
            <p className="text-sm text-ink-400">{active ? 'Converting preview…' : 'Add photos to convert.'}</p>
          )}
        </PreviewFrame>
      }
      queue={<BatchQueue store={store} job={job} tool="convert" processLabel={`Convert to ${formatLabel(target)}`} activeId={active?.id} onActivate={setActiveId} />}
      panel={
        <>
          <Section title="Convert to" icon="convert">
            <Segmented<ImageFormat>
              value={target}
              onChange={(format) => setOutput({ format })}
              options={[
                { value: 'jpeg', label: 'JPG' },
                { value: 'png', label: 'PNG' },
                { value: 'webp', label: 'WebP' },
              ]}
            />
            {target === 'jpeg' && alphaCandidates > 0 && (
              <div className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200" role="alert">
                <Icon name="alert" size={16} />
                <span>
                  {alphaCandidates} image{alphaCandidates > 1 ? 's are' : ' is'} PNG/WebP and may contain transparency. JPG cannot store transparency — transparent areas will be filled with the background color below.
                  {lostTransparency > 0 && ` (${lostTransparency} processed image${lostTransparency > 1 ? 's' : ''} actually had transparency.)`}
                </span>
              </div>
            )}
            {target === 'jpeg' && <ColorInput label="Background for transparent areas" value={output.background} onChange={(background) => setOutput({ background })} />}
            {target !== 'png' && <Slider label="Quality" value={output.quality} min={1} max={100} onChange={(quality) => setOutput({ quality })} />}
            {target === 'png' && <p className="text-[11px] text-ink-400">PNG is lossless; the full image quality is kept.</p>}
            <div className="rounded-lg bg-ink-100 p-3 text-xs text-ink-500 dark:bg-ink-900">
              <p className="mb-1.5 font-medium text-ink-700 dark:text-ink-300">Supported conversions</p>
              <ul className="grid grid-cols-2 gap-1">
                {ROUTES.map(([a, b]) => (
                  <li key={a + b}>
                    {a} → {b}
                  </li>
                ))}
              </ul>
              <p className="mt-2">GIF, BMP and AVIF can also be read. Files already in the target format are copied without recompression.</p>
            </div>
          </Section>
          <Section title="File names" icon="file" defaultOpen={false}>
            <FileNameSettings />
          </Section>
        </>
      }
    />
  );
}
