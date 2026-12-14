import { idbClear, idbDelete, idbGet, idbGetAll, idbPut } from '../database/db';
import { uid } from '../image-engine/defaults';
import type { AppSettings, AssetRecord, ExportRecord, Preset, RecentProject } from '../types';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  defaultFormat: 'original',
  defaultQuality: 90,
  filenamePattern: '{name}',
  filenameSuffix: '_pixmark',
  concurrency: 2,
  previewMaxSize: 1600,
  rememberProjectImages: false,
  saveMode: 'download',
  autoCheckUpdates: true,
};

const SETTINGS_KEY = 'app';
const SEEDED_KEY = 'seeded-v1';

/* ---------- settings ---------- */

export async function loadSettings(): Promise<AppSettings> {
  const stored = await idbGet<Partial<AppSettings>>('settings', SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await idbPut('settings', settings, SETTINGS_KEY);
}

export async function getPref<T>(key: string): Promise<T | undefined> {
  return idbGet<T>('settings', `pref:${key}`);
}

export async function setPref<T>(key: string, value: T): Promise<void> {
  await idbPut('settings', value, `pref:${key}`);
}

/* ---------- presets ---------- */

export async function listPresets(): Promise<Preset[]> {
  const all = await idbGetAll<Preset>('presets');
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function savePreset(preset: Preset): Promise<Preset> {
  const p = { ...preset, updatedAt: Date.now() };
  await idbPut('presets', p);
  return p;
}

export async function deletePreset(id: string): Promise<void> {
  await idbDelete('presets', id);
}

export async function duplicatePreset(preset: Preset): Promise<Preset> {
  const now = Date.now();
  const copy: Preset = {
    ...structuredClone(preset),
    id: uid('preset'),
    name: `${preset.name} (copy)`,
    createdAt: now,
    updatedAt: now,
  };
  await idbPut('presets', copy);
  return copy;
}

/** Seed presets once per key (first launch, or when a new built-in set ships). */
export async function seedPresetsOnce(
  make: () => Promise<{ presets: Preset[]; assets: AssetRecord[] }>,
  key: string = SEEDED_KEY,
): Promise<boolean> {
  if (await idbGet<boolean>('settings', key)) return false;
  const { presets, assets } = await make();
  for (const a of assets) await idbPut('assets', a);
  for (const p of presets) await idbPut('presets', p);
  await idbPut('settings', true, key);
  return true;
}

/* ---------- assets (logos) ---------- */

export async function putAsset(asset: AssetRecord): Promise<void> {
  await idbPut('assets', asset);
}

export async function getAsset(id: string): Promise<AssetRecord | undefined> {
  return idbGet<AssetRecord>('assets', id);
}

export async function listAssets(): Promise<AssetRecord[]> {
  return idbGetAll<AssetRecord>('assets');
}

/** Remove logo assets that are not referenced by any preset or the given extra ids. */
export async function pruneAssets(keep: Set<string>): Promise<number> {
  const presets = await listPresets();
  for (const p of presets) p.data.layers?.forEach((l) => l.type === 'logo' && keep.add(l.assetId));
  let removed = 0;
  for (const a of await listAssets()) {
    // Logos bundled with the app are always kept.
    if (!keep.has(a.id) && !a.builtin) {
      await idbDelete('assets', a.id);
      removed++;
    }
  }
  return removed;
}

/* ---------- recent projects ---------- */

const MAX_RECENTS = 12;

export async function listRecents(): Promise<RecentProject[]> {
  const all = await idbGetAll<RecentProject>('recents');
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveRecent(project: RecentProject, image?: Blob | null): Promise<void> {
  await idbPut('recents', project);
  if (image) await idbPut('projectImages', image, project.id);
  const all = await listRecents();
  for (const old of all.slice(MAX_RECENTS)) await deleteRecent(old.id);
}

export async function getRecentImage(id: string): Promise<Blob | undefined> {
  return idbGet<Blob>('projectImages', id);
}

export async function deleteRecent(id: string): Promise<void> {
  await idbDelete('recents', id);
  await idbDelete('projectImages', id);
}

export async function clearRecents(): Promise<void> {
  await idbClear('recents');
  await idbClear('projectImages');
}

/** Remove stored originals and thumbnails (when the user revokes consent). */
export async function forgetProjectImages(): Promise<void> {
  await idbClear('projectImages');
  for (const r of await listRecents()) {
    if (r.thumb || r.hasImage) await idbPut('recents', { ...r, thumb: null, hasImage: false });
  }
}

/* ---------- export history ---------- */

const MAX_EXPORTS = 30;

export async function listExports(): Promise<ExportRecord[]> {
  const all = await idbGetAll<ExportRecord>('exports');
  return all.sort((a, b) => b.date - a.date);
}

export async function recordExport(rec: Omit<ExportRecord, 'id' | 'date'>): Promise<ExportRecord> {
  const full: ExportRecord = { ...rec, id: uid('exp'), date: Date.now() };
  await idbPut('exports', full);
  const all = await listExports();
  for (const old of all.slice(MAX_EXPORTS)) await idbDelete('exports', old.id);
  return full;
}

export async function clearExports(): Promise<void> {
  await idbClear('exports');
}
