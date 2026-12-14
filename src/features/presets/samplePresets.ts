import { createTextLayer, defaultOutput, defaultResize, defaultTile, uid } from '../../image-engine/defaults';
import type { Preset } from '../../types';

/**
 * General-purpose presets created on first launch. The brand logo presets
 * (Inilah.com, Suara Dari Rimba) live in features/brand/brand.ts.
 */
export function buildSamplePresets(): Preset[] {
  const now = Date.now();
  // Placed after the brand presets in the list (older timestamps).
  const base = now - 60_000;
  const mk = (p: Omit<Preset, 'id' | 'createdAt' | 'updatedAt'>, i: number): Preset => ({
    ...p,
    id: uid('preset'),
    createdAt: base - i * 1000,
    updatedAt: base - i * 1000,
  });

  return [
    mk(
      {
        name: 'Copyright Protection',
        kind: 'watermark',
        description: 'Diagonal repeating © text across the whole image.',
        data: {
          layers: [
            createTextLayer({
              name: 'Tiled copyright',
              text: '© inilah.com',
              fontSize: 4.2,
              opacity: 28,
              shadow: { enabled: false, color: 'rgba(0,0,0,0.5)', blur: 0.1, offsetX: 0, offsetY: 0 },
              outline: { enabled: true, color: 'rgba(0,0,0,0.35)', width: 0.03 },
              tile: { ...defaultTile(), enabled: true, pattern: 'diagonal', angle: -30, gapX: 10, gapY: 14, density: 1 },
              position: { anchor: 'cc', custom: null, marginX: 0, marginY: 0 },
            }),
          ],
          output: { ...defaultOutput(), format: 'jpeg', quality: 90 },
        },
      },
      0,
    ),
    mk(
      {
        name: 'Editorial Photo Credit',
        kind: 'watermark',
        description: 'Discreet photographer credit, bottom-right with a soft shadow.',
        data: {
          layers: [
            createTextLayer({
              name: 'Credit',
              text: 'Foto: Nama Fotografer/Inilah.com',
              fontSize: 2.6,
              fontWeight: 600,
              opacity: 90,
              position: { anchor: 'br', custom: null, marginX: 2.5, marginY: 2.5 },
            }),
          ],
          output: { ...defaultOutput(), format: 'original', quality: 92 },
        },
      },
      1,
    ),
    mk(
      {
        name: 'Instagram Export',
        kind: 'resize',
        description: 'Instagram portrait 1080×1350, center-cropped, high-quality JPG.',
        data: {
          resize: { ...defaultResize(), mode: 'preset', width: 1080, height: 1350, fit: 'cover' },
          output: { ...defaultOutput(), format: 'jpeg', quality: 90, passthroughIfUnchanged: false },
        },
      },
      2,
    ),
    mk(
      {
        name: 'Website Image Optimization',
        kind: 'compress',
        description: 'Max 1920px wide, WebP at quality 80.',
        data: {
          resize: { ...defaultResize(), mode: 'pixels', width: 1920, height: 0, keepAspect: true },
          output: { ...defaultOutput(), format: 'webp', quality: 80, passthroughIfUnchanged: false, keepSmaller: false },
        },
      },
      3,
    ),
    mk(
      {
        name: 'PNG to WebP (lossless-ish)',
        kind: 'convert',
        description: 'Convert to WebP at quality 95, keeping transparency.',
        data: { output: { ...defaultOutput(), format: 'webp', quality: 95 } },
      },
      4,
    ),
  ];
}
