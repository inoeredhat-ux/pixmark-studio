import { useEffect, useMemo, useState } from 'react';
import { Section } from '../../components/controls';
import { Icon } from '../../components/Icon';
import { PreviewFrame, ToolLayout } from '../../components/ToolLayout';
import { useItemPreview } from '../../hooks/useItemPreview';
import { queues, type QueueItem } from '../../stores/queueStore';
import { useApp } from '../../stores/appStore';
import { useWatermark } from '../../stores/watermarkStore';
import { BatchQueue } from '../export/BatchQueue';
import { FileNameSettings, OutputSettings } from '../export/OutputSettings';
import { PresetActions } from '../presets/PresetActions';
import { LayersPanel, PositionPanel, RepeatPanel, StylePanel } from '../watermark/panels';
import { WatermarkCanvas } from '../watermark/WatermarkCanvas';

const store = queues.batch;

export default function BatchWatermark() {
  const { layers, assets, selectedId, select, updateLayer, output, setOutput } = useWatermark();
  const count = store((s) => s.items.length);
  const [activeId, setActiveId] = useState<string | null>(null);
  const { preview, loading } = useItemPreview(store, activeId);
  const assetMap = useMemo(() => useWatermark.getState().assetMap(), [assets]); // eslint-disable-line react-hooks/exhaustive-deps
  const navigate = useApp((s) => s.navigate);

  useEffect(() => {
    void useWatermark.getState().ensureAssets(layers.filter((l) => l.type === 'logo').map((l) => (l as { assetId: string }).assetId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One watermark configuration for every image; relative units adapt it to each size.
  const job = (_item: QueueItem) => {
    const s = useWatermark.getState();
    return { pipeline: { watermark: s.layers, output: s.output }, assets: s.assetBlobs() };
  };

  return (
    <ToolLayout
      title="Batch Watermark"
      subtitle="One watermark design applied to every photo — sizes adapt to each image automatically."
      queueCount={count}
      headerActions={
        <>
          <PresetActions kind="watermark" getData={() => ({ layers: useWatermark.getState().layers, output: useWatermark.getState().output })} />
          <button className="btn btn-ghost" onClick={() => navigate('watermark')}>
            <Icon name="stamp" size={16} /> Open Studio
          </button>
        </>
      }
      preview={
        <PreviewFrame
          footer={preview ? `Live preview: ${preview.item.name} (${preview.width}×${preview.height}). Drag watermarks to reposition them for all images.` : 'Select a photo in the queue to preview the watermark.'}
        >
          {preview ? (
            <WatermarkCanvas
              bitmap={preview.bitmap}
              layers={layers}
              assets={assetMap}
              selectedId={selectedId}
              onSelect={select}
              onMove={(id, p) => {
                const l = useWatermark.getState().layers.find((x) => x.id === id);
                if (l) updateLayer(id, { position: { ...l.position, custom: p } });
              }}
            />
          ) : (
            <p className="text-sm text-ink-400">{loading ? 'Loading preview…' : 'Add photos to see the watermark preview.'}</p>
          )}
        </PreviewFrame>
      }
      queue={<BatchQueue store={store} job={job} tool="batch" processLabel="Watermark" activeId={preview?.item.id ?? activeId} onActivate={setActiveId} />}
      panel={
        <>
          <Section title="Watermark layers" icon="layers">
            <LayersPanel />
          </Section>
          <Section title="Style" icon="palette" defaultOpen={false}>
            <StylePanel />
          </Section>
          <Section title="Position" icon="move" defaultOpen={false}>
            <PositionPanel />
          </Section>
          <Section title="Repeat pattern" icon="tile" defaultOpen={false}>
            <RepeatPanel />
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
