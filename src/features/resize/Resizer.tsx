import { useEffect, useRef, useState } from 'react';
import { ColorInput, NumberInput, Section, Segmented, Slider, Toggle } from '../../components/controls';
import { PreviewFrame, ToolLayout } from '../../components/ToolLayout';
import { useElementSize } from '../../hooks/useDebounced';
import { useItemPreview } from '../../hooks/useItemPreview';
import { SOCIAL_PRESETS } from '../../image-engine/defaults';
import { planResize } from '../../image-engine/resize/resize';
import type { ResizeFit, ResizeMode } from '../../image-engine/types';
import { queues } from '../../stores/queueStore';
import { useResizeTool } from '../../stores/toolStores';
import { BatchQueue } from '../export/BatchQueue';
import { FileNameSettings, OutputSettings } from '../export/OutputSettings';
import { PresetActions } from '../presets/PresetActions';

const store = queues.resize;

/** Real-time preview: the active image rendered exactly as it will be resized (cover crop, padding…). */
function ResizePreview({ bitmap, width, height }: { bitmap: ImageBitmap; width: number; height: number }) {
  const resize = useResizeTool((s) => s.resize);
  const plan = planResize(width, height, resize);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [boxRef, box] = useElementSize<HTMLDivElement>();
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    // Draw at a display-friendly size with the same proportions as the output.
    const max = 1200;
    const k = Math.min(1, max / Math.max(plan.width, plan.height));
    c.width = Math.max(1, Math.round(plan.width * k));
    c.height = Math.max(1, Math.round(plan.height * k));
    const ctx = c.getContext('2d')!;
    const sx = bitmap.width / width;
    if (plan.fill) {
      ctx.fillStyle = plan.fill;
      ctx.fillRect(0, 0, c.width, c.height);
    } else ctx.clearRect(0, 0, c.width, c.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, plan.src.x * sx, plan.src.y * sx, plan.src.w * sx, plan.src.h * sx, plan.dst.x * k, plan.dst.y * k, plan.dst.w * k, plan.dst.h * k);
  }, [bitmap, width, height, plan.width, plan.height, plan.src.x, plan.src.y, plan.src.w, plan.src.h, plan.dst.x, plan.dst.y, plan.dst.w, plan.dst.h, plan.fill]);
  const s = box.width && box.height ? Math.min(box.width / plan.width, box.height / plan.height, 1e9) : 0;
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2">
      <div ref={boxRef} className="flex min-h-0 w-full flex-1 items-center justify-center">
        <canvas ref={canvas} className="checker shadow-lg" style={{ width: Math.floor(plan.width * s), height: Math.floor(plan.height * s) }} />
      </div>
      <div className="rounded-full bg-navy-900/85 px-3 py-1 text-xs font-medium text-white tabular-nums">
        {width}×{height} → {plan.width}×{plan.height}px
      </div>
    </div>
  );
}

export default function Resizer() {
  const { resize, output, setResize, setOutput } = useResizeTool();
  const count = store((s) => s.items.length);
  const [activeId, setActiveId] = useState<string | null>(null);
  const { preview, loading } = useItemPreview(store, activeId);

  const job = () => {
    const s = useResizeTool.getState();
    return { pipeline: { resize: s.resize, output: s.output }, assets: [] };
  };
  const presetMatch = SOCIAL_PRESETS.find((p) => p.width === resize.width && p.height === resize.height);

  return (
    <ToolLayout
      title="Image Resizer"
      subtitle="Resize by pixels, percentage or social media size — one image or hundreds."
      queueCount={count}
      headerActions={<PresetActions kind="resize" getData={() => ({ resize: useResizeTool.getState().resize, output: useResizeTool.getState().output })} />}
      preview={
        <PreviewFrame footer={preview ? `Real-time preview of ${preview.item.name}` : undefined}>
          {preview ? <ResizePreview bitmap={preview.bitmap} width={preview.width} height={preview.height} /> : <p className="text-sm text-ink-400">{loading ? 'Loading preview…' : 'Add photos to preview the new size.'}</p>}
        </PreviewFrame>
      }
      queue={<BatchQueue store={store} job={job} tool="resize" processLabel="Resize" activeId={preview?.item.id ?? activeId} onActivate={setActiveId} />}
      panel={
        <>
          <Section title="Size" icon="resize">
            <Segmented<ResizeMode>
              label="Resize by"
              value={resize.mode === 'none' ? 'pixels' : resize.mode}
              onChange={(mode) => setResize({ mode })}
              options={[
                { value: 'pixels', label: 'Pixels' },
                { value: 'percent', label: 'Percent' },
                { value: 'preset', label: 'Social' },
              ]}
            />
            {resize.mode === 'percent' && <Slider label="Scale" value={resize.percent} min={1} max={400} unit="%" onChange={(percent) => setResize({ percent })} />}
            {(resize.mode === 'pixels' || resize.mode === 'none') && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <NumberInput label="Width" value={resize.width} max={16384} suffix="px" placeholder="auto" onChange={(width) => setResize({ width, mode: 'pixels' })} />
                  <NumberInput label="Height" value={resize.height} max={16384} suffix="px" placeholder="auto" onChange={(height) => setResize({ height, mode: 'pixels' })} />
                </div>
                <Toggle label="Maintain aspect ratio" description={resize.keepAspect ? 'Fits inside the width/height (leave one empty for auto).' : 'Stretches to the exact size.'} checked={resize.keepAspect} onChange={(keepAspect) => setResize({ keepAspect })} />
                <Toggle label="Allow enlarging" description="Off: smaller images keep their size." checked={resize.allowUpscale} onChange={(allowUpscale) => setResize({ allowUpscale })} />
              </>
            )}
            {resize.mode === 'preset' && (
              <>
                <div className="grid grid-cols-1 gap-1.5">
                  {SOCIAL_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setResize({ width: p.width, height: p.height })}
                      className={`flex min-h-11 items-center justify-between rounded-lg border px-3 text-sm ${presetMatch?.id === p.id ? 'border-accent-500 bg-accent-500/8 font-medium' : 'border-ink-200 dark:border-ink-700'}`}
                    >
                      <span>{p.label}</span>
                      <span className="text-xs text-ink-500 tabular-nums">
                        {p.width} × {p.height}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <NumberInput label="Custom width" value={resize.width} max={16384} suffix="px" onChange={(width) => setResize({ width })} />
                  <NumberInput label="Custom height" value={resize.height} max={16384} suffix="px" onChange={(height) => setResize({ height })} />
                </div>
                <Segmented<ResizeFit>
                  label="Fit"
                  value={resize.fit}
                  onChange={(fit) => setResize({ fit })}
                  size="sm"
                  options={[
                    { value: 'cover', label: 'Crop', title: 'Fill the frame, crop the overflow' },
                    { value: 'pad', label: 'Pad', title: 'Fit inside and add borders' },
                    { value: 'contain', label: 'Fit', title: 'Fit inside, keep proportions' },
                    { value: 'stretch', label: 'Stretch', title: 'Distort to the exact size' },
                  ]}
                />
                {resize.fit === 'pad' && <ColorInput label="Border color" value={resize.background} onChange={(background) => setResize({ background })} />}
                <Toggle label="Allow enlarging" checked={resize.allowUpscale} onChange={(allowUpscale) => setResize({ allowUpscale })} />
              </>
            )}
          </Section>
          <Section title="Output" icon="download">
            <OutputSettings output={output} onChange={setOutput} />
            <FileNameSettings />
          </Section>
        </>
      }
    />
  );
}
