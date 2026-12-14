import { useRef } from 'react';
import { ColorInput, Field, Segmented, Select, Slider, Toggle } from '../../components/controls';
import { Icon } from '../../components/Icon';
import { FONT_FAMILIES } from '../../image-engine/defaults';
import type { Anchor, LogoLayer, TextLayer, TilePattern, WatermarkLayer } from '../../image-engine/types';
import { useWatermark } from '../../stores/watermarkStore';
import { BRAND_LIST, isBrandAssetId, logoShadow } from '../brand/brand';
import { brandLogoUrl } from '../brand/brandLogos';

const ANCHORS: Anchor[] = ['tl', 'tc', 'tr', 'cl', 'cc', 'cr', 'bl', 'bc', 'br'];
const ANCHOR_LABEL: Record<Anchor, string> = {
  tl: 'Top left',
  tc: 'Top center',
  tr: 'Top right',
  cl: 'Center left',
  cc: 'Center',
  cr: 'Center right',
  bl: 'Bottom left',
  bc: 'Bottom center',
  br: 'Bottom right',
};

function useSelected(): WatermarkLayer | undefined {
  return useWatermark((s) => s.layers.find((l) => l.id === s.selectedId) ?? s.layers[0]);
}

function update(id: string, patch: Partial<WatermarkLayer>) {
  useWatermark.getState().updateLayer(id, patch);
}

/* ---------------- Brand logos ---------------- */

/** One-tap buttons for the logos bundled with the app. */
function BrandLogoPicker() {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="label">Brand logos</span>
      <div className="grid grid-cols-2 gap-2">
        {BRAND_LIST.map((b) => (
          <button
            key={b.id}
            className="flex min-h-12 items-center justify-center rounded-lg bg-navy-900 px-2 py-1.5 ring-accent-500 hover:ring-2 focus-visible:ring-2"
            onClick={() => void useWatermark.getState().addLogoFromAsset(b.id)}
            title={`Add the ${b.name} logo`}
            aria-label={`Add the ${b.name} logo`}
          >
            <img src={brandLogoUrl(b.id)} alt="" className="max-h-8 max-w-full object-contain" />
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Layers ---------------- */

export function LayersPanel() {
  const { layers, selectedId, select, addText, addLogo, removeLayer, duplicateLayer, moveLayer, updateLayer, assets } = useWatermark();
  const logoInput = useRef<HTMLInputElement>(null);
  const current = selectedId ?? layers[0]?.id;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <button className="btn btn-secondary" onClick={addText}>
          <Icon name="text" size={16} /> Add text
        </button>
        <button className="btn btn-secondary" onClick={() => logoInput.current?.click()}>
          <Icon name="image" size={16} /> Add logo
        </button>
        <input
          ref={logoInput}
          type="file"
          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void addLogo(f);
          }}
        />
      </div>
      <BrandLogoPicker />
      {!layers.length && <p className="text-center text-xs text-ink-400">No watermark layers yet. Add text or a logo.</p>}
      <ul className="flex flex-col gap-1" aria-label="Watermark layers">
        {[...layers].reverse().map((l) => {
          const active = l.id === current;
          const thumb = l.type === 'logo' ? assets[l.assetId] : null;
          return (
            <li key={l.id} className={`flex items-center gap-1 rounded-lg border px-1.5 ${active ? 'border-accent-500 bg-accent-500/6' : 'border-ink-200 dark:border-ink-800'}`}>
              <button className="btn btn-ghost btn-icon" onClick={() => updateLayer(l.id, { visible: !l.visible })} title={l.visible ? 'Hide' : 'Show'} aria-label={l.visible ? `Hide ${l.name}` : `Show ${l.name}`}>
                <Icon name={l.visible ? 'eye' : 'eyeOff'} size={16} />
              </button>
              <button className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left text-sm" onClick={() => select(l.id)} aria-current={active}>
                {l.type === 'text' ? (
                  <Icon name="text" size={16} className="text-ink-400" />
                ) : thumb ? (
                  <span className="checker flex h-6 w-6 items-center justify-center overflow-hidden rounded">
                    <Icon name="image" size={14} className="text-ink-400" />
                  </span>
                ) : (
                  <Icon name="alert" size={16} className="text-amber-500" />
                )}
                <span className={`truncate ${l.visible ? '' : 'text-ink-400 line-through'}`}>{l.type === 'text' ? l.text.split('\n')[0] || l.name : l.name}</span>
                {l.tile.enabled && <Icon name="tile" size={14} className="text-accent-500" />}
              </button>
              {active && (
                <>
                  <button className="btn btn-ghost btn-icon" onClick={() => moveLayer(l.id, 1)} title="Bring forward" aria-label="Bring forward">
                    <Icon name="up" size={16} />
                  </button>
                  <button className="btn btn-ghost btn-icon" onClick={() => moveLayer(l.id, -1)} title="Send backward" aria-label="Send backward">
                    <Icon name="down" size={16} />
                  </button>
                  <button className="btn btn-ghost btn-icon" onClick={() => duplicateLayer(l.id)} title="Duplicate" aria-label="Duplicate layer">
                    <Icon name="copy" size={16} />
                  </button>
                  <button className="btn btn-ghost btn-icon text-red-500" onClick={() => removeLayer(l.id)} title="Delete" aria-label="Delete layer">
                    <Icon name="trash" size={16} />
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------------- Style (text or logo) ---------------- */

function TextStyle({ l }: { l: TextLayer }) {
  return (
    <div className="flex flex-col gap-4">
      <Field label="Text" htmlFor="wm-text" hint="Use Enter for multiple lines.">
        <textarea id="wm-text" className="input h-auto min-h-16 py-2" rows={2} value={l.text} onChange={(e) => update(l.id, { text: e.target.value })} />
      </Field>
      <Select label="Font" value={l.fontFamily} options={FONT_FAMILIES.map((f) => ({ value: f.value, label: f.label }))} onChange={(fontFamily) => update(l.id, { fontFamily })} />
      <Slider label="Size" value={l.fontSize} min={0.5} max={40} step={0.1} unit="%" onChange={(fontSize) => update(l.id, { fontSize })} />
      <div className="grid grid-cols-2 gap-3">
        <Select
          label="Weight"
          value={l.fontWeight}
          options={[300, 400, 500, 600, 700, 800, 900].map((w) => ({ value: w, label: { 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' }[w]! }))}
          onChange={(fontWeight) => update(l.id, { fontWeight })}
        />
        <Segmented
          label="Style"
          value={l.italic ? 'i' : 'n'}
          onChange={(v) => update(l.id, { italic: v === 'i' })}
          options={[
            { value: 'n', label: 'Normal' },
            { value: 'i', label: <em>Italic</em> },
          ]}
        />
      </div>
      <Segmented
        label="Alignment"
        value={l.align}
        onChange={(align) => update(l.id, { align })}
        options={[
          { value: 'left', label: 'Left' },
          { value: 'center', label: 'Center' },
          { value: 'right', label: 'Right' },
        ]}
      />
      <ColorInput label="Text color" value={l.color} onChange={(color) => update(l.id, { color })} />
      <Slider label="Opacity" value={l.opacity} min={0} max={100} unit="%" onChange={(opacity) => update(l.id, { opacity })} />
      <Slider label="Rotation" value={l.rotation} min={-180} max={180} unit="°" onChange={(rotation) => update(l.id, { rotation })} />
      <Slider label="Letter spacing" value={l.letterSpacing} min={-0.1} max={1} step={0.01} unit="em" onChange={(letterSpacing) => update(l.id, { letterSpacing })} />
      <Slider label="Line height" value={l.lineHeight} min={0.7} max={3} step={0.05} onChange={(lineHeight) => update(l.id, { lineHeight })} />

      <div className="flex flex-col gap-3 rounded-lg border border-ink-200 p-3 dark:border-ink-800">
        <Toggle label="Outline" checked={l.outline.enabled} onChange={(enabled) => update(l.id, { outline: { ...l.outline, enabled } })} />
        {l.outline.enabled && (
          <>
            <ColorInput label="Outline color" value={l.outline.color} onChange={(color) => update(l.id, { outline: { ...l.outline, color } })} />
            <Slider label="Outline width" value={l.outline.width} min={0.01} max={0.3} step={0.01} unit="em" onChange={(width) => update(l.id, { outline: { ...l.outline, width } })} />
          </>
        )}
      </div>
      <div className="flex flex-col gap-3 rounded-lg border border-ink-200 p-3 dark:border-ink-800">
        <Toggle label="Shadow" checked={l.shadow.enabled} onChange={(enabled) => update(l.id, { shadow: { ...l.shadow, enabled } })} />
        {l.shadow.enabled && (
          <>
            <ColorInput label="Shadow color" value={l.shadow.color} onChange={(color) => update(l.id, { shadow: { ...l.shadow, color } })} />
            <Slider label="Blur" value={l.shadow.blur} min={0} max={1} step={0.01} unit="em" onChange={(blur) => update(l.id, { shadow: { ...l.shadow, blur } })} />
            <div className="grid grid-cols-2 gap-3">
              <Slider label="Offset X" value={l.shadow.offsetX} min={-0.5} max={0.5} step={0.01} onChange={(offsetX) => update(l.id, { shadow: { ...l.shadow, offsetX } })} />
              <Slider label="Offset Y" value={l.shadow.offsetY} min={-0.5} max={0.5} step={0.01} onChange={(offsetY) => update(l.id, { shadow: { ...l.shadow, offsetY } })} />
            </div>
          </>
        )}
      </div>
      <div className="flex flex-col gap-3 rounded-lg border border-ink-200 p-3 dark:border-ink-800">
        <Toggle label="Background box" checked={l.background.enabled} onChange={(enabled) => update(l.id, { background: { ...l.background, enabled } })} />
        {l.background.enabled && (
          <>
            <ColorInput label="Background color" value={l.background.color} onChange={(color) => update(l.id, { background: { ...l.background, color } })} />
            <Slider label="Background opacity" value={l.background.opacity} min={0} max={100} unit="%" onChange={(opacity) => update(l.id, { background: { ...l.background, opacity } })} />
            <Slider label="Padding" value={l.background.padding} min={0} max={2} step={0.05} unit="em" onChange={(padding) => update(l.id, { background: { ...l.background, padding } })} />
            <Slider label="Border radius" value={l.background.radius} min={0} max={2} step={0.05} unit="em" onChange={(radius) => update(l.id, { background: { ...l.background, radius } })} />
          </>
        )}
      </div>
    </div>
  );
}

const TINT_SWATCHES = ['#ffffff', '#000000', '#0b1b3a', '#c8102e'];

/** Strength (0..100) of a black rgba() shadow colour. */
const shadowStrength = (color: string) => {
  const m = /rgba?\([^)]*?,\s*([\d.]+)\s*\)$/.exec(color);
  return m ? Math.round(Number(m[1]) * 100) : 45;
};

function LogoColorControls({ l }: { l: LogoLayer }) {
  const tint = l.tint ?? { enabled: false, color: '#0b1b3a' };
  const shadow = l.shadow ?? { ...logoShadow(), enabled: false };
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-ink-100/70 p-3 dark:bg-ink-900">
      <Toggle
        label="Recolour logo"
        description="Useful for white logos on bright photos."
        checked={tint.enabled}
        onChange={(enabled) => update(l.id, { tint: { ...tint, enabled } } as Partial<LogoLayer>)}
      />
      {tint.enabled && (
        <>
          <div className="flex gap-2" role="group" aria-label="Logo colour presets">
            {TINT_SWATCHES.map((c) => (
              <button
                key={c}
                className={`swatch h-8 w-8 rounded-full border ${tint.color.toLowerCase() === c ? 'ring-2 ring-accent-500' : 'border-ink-300'}`}
                style={{ background: c }}
                onClick={() => update(l.id, { tint: { ...tint, color: c } } as Partial<LogoLayer>)}
                aria-label={`Colour ${c}`}
              />
            ))}
          </div>
          <ColorInput label="Logo colour" value={tint.color} onChange={(color) => update(l.id, { tint: { ...tint, color } } as Partial<LogoLayer>)} />
        </>
      )}
      <Toggle label="Shadow" checked={shadow.enabled} onChange={(enabled) => update(l.id, { shadow: { ...shadow, enabled } } as Partial<LogoLayer>)} />
      {shadow.enabled && (
        <>
          <Slider
            label="Shadow strength"
            value={shadowStrength(shadow.color)}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => update(l.id, { shadow: { ...shadow, color: `rgba(0,0,0,${(v / 100).toFixed(2)})` } } as Partial<LogoLayer>)}
          />
          <Slider
            label="Shadow softness"
            value={Math.round(shadow.blur * 100)}
            min={0}
            max={50}
            unit="%"
            onChange={(v) => update(l.id, { shadow: { ...shadow, blur: v / 100 } } as Partial<LogoLayer>)}
          />
        </>
      )}
    </div>
  );
}

function LogoStyle({ l }: { l: LogoLayer }) {
  const asset = useWatermark((s) => s.assets[l.assetId]);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-4">
      {asset ? (
        <p className="text-xs text-ink-500">
          {asset.name} · {asset.width}×{asset.height}px · aspect ratio locked
        </p>
      ) : (
        <p className="text-xs text-amber-600">This logo file is missing. Replace it below.</p>
      )}
      <Select
        label="Logo"
        value={isBrandAssetId(l.assetId) ? l.assetId : 'custom'}
        options={[
          ...BRAND_LIST.map((b) => ({ value: b.id as string, label: b.name })),
          ...(isBrandAssetId(l.assetId) ? [] : [{ value: 'custom', label: asset?.name ?? 'Custom logo' }]),
        ]}
        onChange={async (id) => {
          if (id === 'custom' || id === l.assetId) return;
          await useWatermark.getState().ensureAssets([id]);
          update(l.id, { assetId: id, name: BRAND_LIST.find((b) => b.id === id)?.name ?? l.name } as Partial<LogoLayer>);
        }}
      />
      <Slider label="Size (width)" value={l.size} min={1} max={100} step={0.5} unit="%" onChange={(size) => update(l.id, { size })} />
      <Slider label="Opacity" value={l.opacity} min={0} max={100} unit="%" onChange={(opacity) => update(l.id, { opacity })} />
      <Slider label="Rotation" value={l.rotation} min={-180} max={180} unit="°" onChange={(rotation) => update(l.id, { rotation })} />
      <LogoColorControls l={l} />
      <button className="btn btn-secondary" onClick={() => input.current?.click()}>
        <Icon name="refresh" size={16} /> Replace with my own file
      </button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const st = useWatermark.getState();
          await st.addLogo(f);
          // addLogo appends a new layer; move its asset into this layer instead.
          const added = useWatermark.getState().layers.at(-1);
          if (added && added.type === 'logo' && added.id !== l.id) {
            st.updateLayer(l.id, { assetId: added.assetId } as Partial<LogoLayer>);
            st.removeLayer(added.id);
            st.select(l.id);
          }
        }}
      />
    </div>
  );
}

export function StylePanel() {
  const l = useSelected();
  if (!l) return <p className="text-sm text-ink-400">Select or add a layer.</p>;
  return l.type === 'text' ? <TextStyle l={l} /> : <LogoStyle l={l} />;
}

/* ---------------- Position ---------------- */

export function PositionPanel() {
  const l = useSelected();
  if (!l) return <p className="text-sm text-ink-400">Select or add a layer.</p>;
  const pos = l.position;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <span className="label">Position</span>
        <div className="mt-1.5 grid w-full max-w-[220px] grid-cols-3 gap-1.5" role="radiogroup" aria-label="Position">
          {ANCHORS.map((a) => {
            const active = !pos.custom && pos.anchor === a;
            return (
              <button
                key={a}
                role="radio"
                aria-checked={active}
                title={ANCHOR_LABEL[a]}
                aria-label={ANCHOR_LABEL[a]}
                onClick={() => update(l.id, { position: { ...pos, anchor: a, custom: null } })}
                className={`flex h-11 items-center justify-center rounded-lg border ${active ? 'border-accent-500 bg-accent-500 text-white' : 'border-ink-200 hover:border-accent-400 dark:border-ink-700'}`}
              >
                <span className={`h-2.5 w-2.5 rounded-full ${active ? 'bg-white' : 'bg-ink-300 dark:bg-ink-600'}`} />
              </button>
            );
          })}
        </div>
      </div>
      {pos.custom ? (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-accent-500/8 px-3 py-2 text-xs">
          <span>
            Custom position: {Math.round(pos.custom.x * 100)}%, {Math.round(pos.custom.y * 100)}%
          </span>
          <button className="font-medium text-accent-600" onClick={() => update(l.id, { position: { ...pos, custom: null } })}>
            Snap to grid
          </button>
        </div>
      ) : (
        <p className="text-[11px] text-ink-400">Tip: drag the watermark on the preview to place it anywhere.</p>
      )}
      <Slider label="Horizontal margin" value={pos.marginX} min={0} max={30} step={0.5} unit="%" disabled={!!pos.custom} onChange={(marginX) => update(l.id, { position: { ...pos, marginX } })} />
      <Slider label="Vertical margin" value={pos.marginY} min={0} max={30} step={0.5} unit="%" disabled={!!pos.custom} onChange={(marginY) => update(l.id, { position: { ...pos, marginY } })} />
    </div>
  );
}

/* ---------------- Repeat (tiling) ---------------- */

export function RepeatPanel() {
  const l = useSelected();
  if (!l) return <p className="text-sm text-ink-400">Select or add a layer.</p>;
  const t = l.tile;
  const set = (patch: Partial<typeof t>) => update(l.id, { tile: { ...t, ...patch } });
  return (
    <div className="flex flex-col gap-4">
      <Toggle label="Repeat across the image" description="Tile this layer over the whole photo." checked={t.enabled} onChange={(enabled) => set({ enabled })} />
      {t.enabled && (
        <>
          <Segmented<TilePattern>
            label="Pattern"
            value={t.pattern}
            onChange={(pattern) => set({ pattern })}
            size="sm"
            options={[
              { value: 'diagonal', label: 'Diagonal' },
              { value: 'grid', label: 'Grid' },
              { value: 'horizontal', label: 'Rows' },
              { value: 'vertical', label: 'Columns' },
            ]}
          />
          {t.pattern === 'diagonal' && <Slider label="Pattern angle" value={t.angle} min={-90} max={90} unit="°" onChange={(angle) => set({ angle })} />}
          <Slider label="Horizontal spacing" value={t.gapX} min={0} max={60} step={0.5} unit="%" onChange={(gapX) => set({ gapX })} />
          {t.pattern !== 'horizontal' && <Slider label="Vertical spacing" value={t.gapY} min={0} max={60} step={0.5} unit="%" onChange={(gapY) => set({ gapY })} />}
          <Slider label="Density" value={t.density} min={0.25} max={4} step={0.05} format={(v) => `${v.toFixed(2)}×`} onChange={(density) => set({ density })} />
          <Slider label="Opacity" value={l.opacity} min={0} max={100} unit="%" onChange={(opacity) => update(l.id, { opacity })} />
          {l.type === 'text' ? (
            <Slider label="Watermark size" value={l.fontSize} min={0.5} max={40} step={0.1} unit="%" onChange={(fontSize) => update(l.id, { fontSize } as Partial<TextLayer>)} />
          ) : (
            <Slider label="Watermark size" value={l.size} min={1} max={100} step={0.5} unit="%" onChange={(size) => update(l.id, { size } as Partial<LogoLayer>)} />
          )}
          <Slider label="Item rotation" value={l.rotation} min={-180} max={180} unit="°" onChange={(rotation) => update(l.id, { rotation })} />
          <p className="text-[11px] text-ink-400">Drag the pattern on the preview to shift it.</p>
        </>
      )}
    </div>
  );
}
