import infografisUrl from '../../assets/brand/inilah-infografis.png';
import reviewUrl from '../../assets/brand/inilah-review.png';
import inilahUrl from '../../assets/brand/inilah.png';
import rimbaUrl from '../../assets/brand/suara-dari-rimba.png';
import { getAsset, putAsset } from '../../services/repositories';
import type { AssetRecord } from '../../types';
import { BRAND, BRAND_LIST, isBrandAssetId } from './brand';

/** Bundled file URL per brand asset id (hashed by Vite, precached by the service worker). */
const URLS: Record<string, string> = {
  [BRAND.inilah.id]: inilahUrl,
  [BRAND.rimba.id]: rimbaUrl,
  [BRAND.infografis.id]: infografisUrl,
  [BRAND.review.id]: reviewUrl,
};

export const brandLogoUrl = (id: string): string | undefined => URLS[id];

/** Build the asset record of a bundled brand logo (fetched from the app's own files). */
export async function loadBrandAsset(id: string): Promise<AssetRecord | undefined> {
  const url = URLS[id];
  const meta = BRAND_LIST.find((b) => b.id === id);
  if (!url || !meta) return undefined;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Brand logo ${meta.file} could not be loaded`);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob);
  const rec: AssetRecord = {
    id,
    name: meta.file,
    type: 'image/png',
    blob,
    width: bmp.width,
    height: bmp.height,
    createdAt: Date.now(),
    builtin: url,
  };
  bmp.close();
  return rec;
}

/**
 * Make sure every brand logo is in the local asset store, so presets, recent
 * projects and preset export can use them like any imported logo. A logo is
 * refreshed when a new app version ships a different file.
 */
export async function ensureBrandAssets(): Promise<void> {
  for (const b of BRAND_LIST) {
    const existing = await getAsset(b.id).catch(() => undefined);
    if (existing && existing.builtin === URLS[b.id]) continue;
    const rec = await loadBrandAsset(b.id);
    if (rec) await putAsset(rec);
  }
}

/** Read an asset from storage, falling back to the bundled file for brand logos. */
export async function resolveAsset(id: string): Promise<AssetRecord | undefined> {
  const stored = await getAsset(id).catch(() => undefined);
  if (stored) return stored;
  return isBrandAssetId(id) ? loadBrandAsset(id) : undefined;
}
