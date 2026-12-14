import { createLogoLayer, createTextLayer, defaultOutput, defaultTile, uid } from '../../image-engine/defaults';
import type { LogoLayer } from '../../image-engine/types';
import type { Preset } from '../../types';

/**
 * Built-in brand logos. The PNG files live in src/assets/brand and are bundled
 * with the app (and cached for offline use); see brandLogos.ts for loading.
 */
export const BRAND = {
  inilah: { id: 'brand-inilah', name: 'Inilah.com', file: 'inilah.png' },
  rimba: { id: 'brand-suara-dari-rimba', name: 'Suara Dari Rimba', file: 'suara-dari-rimba.png' },
} as const;

export const BRAND_LIST = [BRAND.inilah, BRAND.rimba];
export const DEFAULT_BRAND_ID = BRAND.inilah.id;

export const isBrandAssetId = (id: string) => id.startsWith('brand-');
export const brandName = (id: string) => BRAND_LIST.find((b) => b.id === id)?.name;

/** Soft dark shadow so the white logos stay readable on bright photos. */
export const logoShadow = (): NonNullable<LogoLayer['shadow']> => ({
  enabled: true,
  color: 'rgba(0,0,0,0.6)',
  blur: 0.1,
  offsetX: 0,
  offsetY: 0.04,
});

/** A logo layer for a brand logo with sensible defaults (bottom-right, with shadow). */
export function brandLogoLayer(assetId: string, partial: Partial<LogoLayer> = {}): LogoLayer {
  return createLogoLayer(assetId, {
    name: brandName(assetId) ?? 'Logo',
    size: assetId === BRAND.rimba.id ? 18 : 24,
    opacity: 90,
    position: { anchor: 'br', custom: null, marginX: 3, marginY: 3 },
    shadow: logoShadow(),
    tint: { enabled: false, color: '#0b1b3a' },
    ...partial,
  });
}

/** The watermark every new user starts with: the Inilah.com logo. */
export function defaultBrandLayers(): LogoLayer[] {
  return [brandLogoLayer(DEFAULT_BRAND_ID)];
}

/** Ready-made presets for both brands (seeded once, also for existing installs). */
export function buildBrandPresets(): Preset[] {
  const now = Date.now();
  let i = 0;
  const mk = (p: Omit<Preset, 'id' | 'createdAt' | 'updatedAt'>): Preset => {
    const t = now - i++ * 1000;
    return { ...p, id: uid('preset'), createdAt: t, updatedAt: t };
  };
  const out = { ...defaultOutput(), format: 'original' as const, quality: 92 };
  const tiled = (id: string, size: number) =>
    brandLogoLayer(id, {
      name: `${brandName(id)} (repeating)`,
      size,
      opacity: 16,
      shadow: { ...logoShadow(), enabled: false },
      position: { anchor: 'cc', custom: null, marginX: 0, marginY: 0 },
      tile: { ...defaultTile(), enabled: true, pattern: 'diagonal', angle: -30, gapX: 8, gapY: 12, density: 1 },
    });

  return [
    mk({
      name: 'Inilah.com — Logo',
      kind: 'watermark',
      description: 'Inilah.com logo bottom-right with a soft shadow.',
      data: { layers: [brandLogoLayer(BRAND.inilah.id)], output: out },
    }),
    mk({
      name: 'Inilah.com — Logo + photo credit',
      kind: 'watermark',
      description: 'Logo bottom-right, photographer credit bottom-left.',
      data: {
        layers: [
          brandLogoLayer(BRAND.inilah.id),
          createTextLayer({
            name: 'Photo credit',
            text: 'Foto: Nama Fotografer',
            fontSize: 2.4,
            fontWeight: 600,
            opacity: 92,
            position: { anchor: 'bl', custom: null, marginX: 3, marginY: 3 },
          }),
        ],
        output: out,
      },
    }),
    mk({
      name: 'Inilah.com — Anti-copy (repeating)',
      kind: 'watermark',
      description: 'Faint diagonal Inilah.com logos across the whole photo.',
      data: { layers: [tiled(BRAND.inilah.id, 16)], output: out },
    }),
    mk({
      name: 'Suara Dari Rimba — Logo',
      kind: 'watermark',
      description: 'Suara Dari Rimba logo bottom-right with a soft shadow.',
      data: { layers: [brandLogoLayer(BRAND.rimba.id)], output: out },
    }),
    mk({
      name: 'Suara Dari Rimba — Anti-copy (repeating)',
      kind: 'watermark',
      description: 'Faint diagonal Suara Dari Rimba logos across the whole photo.',
      data: { layers: [tiled(BRAND.rimba.id, 13)], output: out },
    }),
  ];
}
