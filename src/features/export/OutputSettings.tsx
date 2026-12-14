import { ColorInput, NumberInput, Segmented, Slider, Toggle } from '../../components/controls';
import type { OutputFormat, OutputOptions } from '../../image-engine/types';
import { pngBitsForQuality } from '../../image-engine/compression/encode';
import { useApp } from '../../stores/appStore';

const FORMATS: { value: OutputFormat; label: string }[] = [
  { value: 'original', label: 'Original' },
  { value: 'jpeg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WebP' },
];

export function OutputSettings({
  output,
  onChange,
  showTarget,
  showOriginal = true,
  showBackground = true,
}: {
  output: OutputOptions;
  onChange: (patch: Partial<OutputOptions>) => void;
  showTarget?: boolean;
  showOriginal?: boolean;
  showBackground?: boolean;
}) {
  const isPng = output.format === 'png';
  return (
    <div className="flex flex-col gap-4">
      <Segmented label="Format" value={output.format} options={FORMATS.filter((f) => showOriginal || f.value !== 'original')} onChange={(format) => onChange({ format })} />
      <Slider
        label={isPng ? 'PNG colour depth' : 'Quality'}
        value={output.quality}
        min={1}
        max={100}
        onChange={(quality) => onChange({ quality })}
        format={(v) => (isPng ? (v >= 100 ? 'Lossless' : `${pngBitsForQuality(v)}-bit`) : `${v}`)}
      />
      {isPng && <p className="-mt-2 text-[11px] text-ink-400">PNG is lossless. Values below 100 reduce colours (with dithering) to shrink the file.</p>}
      {output.format === 'original' && <p className="-mt-2 text-[11px] text-ink-400">Each image keeps its own format. Quality applies to JPG and WebP.</p>}
      {showTarget && (
        <div className="flex flex-col gap-2">
          <Toggle
            label="Target file size"
            description="Searches the best quality under the limit; the result is verified after encoding."
            checked={output.targetSizeKB != null}
            onChange={(v) => onChange({ targetSizeKB: v ? 300 : null })}
          />
          {output.targetSizeKB != null && <NumberInput label="Maximum size" value={output.targetSizeKB} min={5} max={50000} suffix="KB" onChange={(targetSizeKB) => onChange({ targetSizeKB: Math.max(5, targetSizeKB) })} />}
        </div>
      )}
      {showBackground && (output.format === 'jpeg' || output.format === 'original') && (
        <ColorInput label="Background for transparent areas (JPG)" value={output.background} onChange={(background) => onChange({ background })} />
      )}
    </div>
  );
}

export function FileNameSettings() {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="label">File name pattern</span>
          <input className="input" value={settings.filenamePattern} onChange={(e) => void update({ filenamePattern: e.target.value })} placeholder="{name}" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="label">Suffix</span>
          <input className="input" value={settings.filenameSuffix} onChange={(e) => void update({ filenameSuffix: e.target.value })} placeholder="_pixmark" />
        </label>
      </div>
      <p className="text-[11px] text-ink-400">
        Tokens: {'{name} {index} {date} {width} {height} {format}'}. Originals are never overwritten — duplicate names get “(2)”.
      </p>
    </div>
  );
}
