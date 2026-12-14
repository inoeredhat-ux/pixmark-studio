import type {
  Adjustments,
  EditOps,
  LayerPosition,
  LogoLayer,
  OutputOptions,
  ResizeOps,
  TextLayer,
  TileSettings,
} from './types';

export const FONT_FAMILIES: { label: string; value: string }[] = [
  { label: 'System UI', value: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  { label: 'Sans Serif', value: 'Arial, Helvetica, "Liberation Sans", sans-serif' },
  { label: 'Segoe / Roboto', value: '"Segoe UI", Roboto, "Noto Sans", sans-serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, "DejaVu Sans", sans-serif' },
  { label: 'Trebuchet', value: '"Trebuchet MS", "Lucida Grande", sans-serif' },
  { label: 'Impact', value: 'Impact, "Arial Black", "Haettenschweiler", sans-serif' },
  { label: 'Serif', value: 'Georgia, "Times New Roman", "Liberation Serif", serif' },
  { label: 'Times', value: '"Times New Roman", Times, "Noto Serif", serif' },
  { label: 'Monospace', value: '"Cascadia Code", Consolas, "Courier New", "DejaVu Sans Mono", monospace' },
  { label: 'Handwriting', value: '"Segoe Script", "Brush Script MT", "Comic Sans MS", cursive' },
];

let counter = 0;
export function uid(prefix = 'id'): string {
  counter = (counter + 1) % 1e6;
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${rnd}${counter.toString(36)}`;
}

export const defaultPosition = (): LayerPosition => ({
  anchor: 'br',
  custom: null,
  marginX: 3,
  marginY: 3,
});

export const defaultTile = (): TileSettings => ({
  enabled: false,
  pattern: 'diagonal',
  gapX: 8,
  gapY: 10,
  angle: -30,
  density: 1,
});

export function createTextLayer(partial: Partial<TextLayer> = {}): TextLayer {
  return {
    id: uid('txt'),
    type: 'text',
    name: 'Text',
    visible: true,
    opacity: 80,
    rotation: 0,
    position: defaultPosition(),
    tile: defaultTile(),
    text: '© inilah.com',
    fontFamily: FONT_FAMILIES[1].value,
    fontSize: 5,
    fontWeight: 700,
    italic: false,
    color: '#ffffff',
    letterSpacing: 0,
    lineHeight: 1.2,
    align: 'center',
    outline: { enabled: false, color: '#0b1b3a', width: 0.06 },
    shadow: { enabled: true, color: 'rgba(0,0,0,0.55)', blur: 0.15, offsetX: 0.04, offsetY: 0.04 },
    background: { enabled: false, color: '#0b1b3a', opacity: 60, padding: 0.4, radius: 0.25 },
    ...partial,
  };
}

export function createLogoLayer(assetId: string, partial: Partial<LogoLayer> = {}): LogoLayer {
  return {
    id: uid('logo'),
    type: 'logo',
    name: 'Logo',
    visible: true,
    opacity: 90,
    rotation: 0,
    position: { ...defaultPosition(), anchor: 'tr' },
    tile: defaultTile(),
    assetId,
    size: 18,
    ...partial,
  };
}

export const defaultAdjustments = (): Adjustments => ({
  brightness: 0,
  contrast: 0,
  saturation: 0,
  sharpness: 0,
  grayscale: false,
  filter: 'none',
  filterStrength: 100,
});

export const defaultEditOps = (): EditOps => ({
  rotate90: 0,
  flipH: false,
  flipV: false,
  angle: 0,
  crop: null,
  adjust: defaultAdjustments(),
});

export const defaultResize = (): ResizeOps => ({
  mode: 'none',
  width: 1920,
  height: 0,
  percent: 50,
  keepAspect: true,
  fit: 'cover',
  background: '#ffffff',
  allowUpscale: false,
});

export const defaultOutput = (): OutputOptions => ({
  format: 'original',
  quality: 90,
  targetSizeKB: null,
  background: '#ffffff',
  keepSmaller: false,
  passthroughIfUnchanged: true,
});

export const SOCIAL_PRESETS: { id: string; label: string; width: number; height: number }[] = [
  { id: 'ig-square', label: 'Instagram Square', width: 1080, height: 1080 },
  { id: 'ig-portrait', label: 'Instagram Portrait', width: 1080, height: 1350 },
  { id: 'ig-story', label: 'Instagram Story', width: 1080, height: 1920 },
  { id: 'fb-post', label: 'Facebook Post', width: 1200, height: 630 },
  { id: 'yt-thumb', label: 'YouTube Thumbnail', width: 1280, height: 720 },
];
