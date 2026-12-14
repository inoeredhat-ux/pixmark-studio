import { createLogoLayer, createTextLayer, defaultOutput, defaultTile, uid } from '../../image-engine/defaults';
import type { LogoLayer } from '../../image-engine/types';
import type { Preset } from '../../types';

/**
 * Built-in brand logos. The PNG files live in src/assets/brand and are bundled
 * with the app (and cached for offline use); see brandLogos.ts for loading.
 */
export interface BrandLogo {
  id: string;
  name: string;
  file: string;
  /** Default width, in % of the photo's short side (wide logos get more). */
  size: number;
  /** Full-colour logo: readable as is, so no shadow by default. */
  colored?: boolean;
}

export const BRAND = {
  inilah: { id: 'brand-inilah', name: 'Inilah.com', file: 'inilah.png', size: 24 },
  rimba: { id: 'brand-suara-dari-rimba', name: 'Suara Dari Rimba', file: 'suara-dari-rimba.png', size: 18 },
  infografis: { id: 'brand-inilah-infografis', name: 'Inilah Infografis', file: 'inilah-infografis.png', size: 22, colored: true },
  review: { id: 'brand-inilah-review', name: 'Inilah Review', file: 'inilah-review.png', size: 30 },
} as const satisfies Record<string, BrandLogo>;

export const BRAND_LIST: readonly BrandLogo[] = [BRAND.inilah, BRAND.infografis, BRAND.review, BRAND.rimba];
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
  const meta = BRAND_LIST.find((b) => b.id === assetId);
  return createLogoLayer(assetId, {
    name: meta?.name ?? 'Logo',
    size: meta?.size ?? 24,
    opacity: meta?.colored ? 100 : 90,
    position: { anchor: 'br', custom: null, marginX: 3, marginY: 3 },
    shadow: { ...logoShadow(), enabled: !meta?.colored },
    tint: { enabled: false, color: '#0b1b3a' },
    ...partial,
  });
}

/** The watermark every new user starts with: the Inilah.com logo. */
export function defaultBrandLayers(): LogoLayer[] {
  return [brandLogoLayer(DEFAULT_BRAND_ID)];
}

type PresetDraft = Omit<Preset, 'id' | 'createdAt' | 'updatedAt'>;

/** Give drafts ids and timestamps, newest first, starting `offset` ms ago. */
function stamp(drafts: PresetDraft[], offset = 0): Preset[] {
  const now = Date.now() - offset;
  return drafts.map((p, i) => {
    const t = now - i * 1000;
    return { ...p, id: uid('preset'), createdAt: t, updatedAt: t };
  });
}

const brandOutput = () => ({ ...defaultOutput(), format: 'original' as const, quality: 92 });

/**
 * Presets for the logos added in the second batch (Inilah Infografis, Inilah
 * Review). Seeded under their own key so existing installs get them too.
 * Stamped slightly older so the Inilah.com presets stay at the top.
 */
export function buildBrandPresetsV2(): Preset[] {
  const out = brandOutput();
  return stamp(
    [
      {
        name: 'Inilah Infografis — Logo',
        kind: 'watermark',
        description: 'Full-colour Inilah Infografis logo bottom-right.',
        data: { layers: [brandLogoLayer(BRAND.infografis.id)], output: out },
      },
      {
        name: 'Inilah Review — Logo',
        kind: 'watermark',
        description: 'Inilah Review logo bottom-right with a soft shadow.',
        data: { layers: [brandLogoLayer(BRAND.review.id)], output: out },
      },
    ],
    10_000,
  );
}

/** Ready-made presets for Inilah.com and Suara Dari Rimba (seeded once, also for existing installs). */
export function buildBrandPresets(): Preset[] {
  const mk = (p: PresetDraft) => p;
  const out = brandOutput();
  const tiled = (id: string, size: number) =>
    brandLogoLayer(id, {
      name: `${brandName(id)} (repeating)`,
      size,
      opacity: 16,
      shadow: { ...logoShadow(), enabled: false },
      position: { anchor: 'cc', custom: null, marginX: 0, marginY: 0 },
      tile: { ...defaultTile(), enabled: true, pattern: 'diagonal', angle: -30, gapX: 8, gapY: 12, density: 1 },
    });

  return stamp([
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
  ]);
}
