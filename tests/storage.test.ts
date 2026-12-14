import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { closeDb, DB_NAME } from '../src/database/db';
import { createLogoLayer } from '../src/image-engine/defaults';
import { buildSamplePresets } from '../src/features/presets/samplePresets';
import { BRAND, BRAND_LIST, brandLogoLayer, buildBrandPresets, buildBrandPresetsV2, defaultBrandLayers } from '../src/features/brand/brand';
import {
  DEFAULT_SETTINGS,
  clearRecents,
  deletePreset,
  duplicatePreset,
  forgetProjectImages,
  getAsset,
  getRecentImage,
  listExports,
  listPresets,
  listRecents,
  loadSettings,
  pruneAssets,
  putAsset,
  recordExport,
  saveRecent,
  savePreset,
  saveSettings,
  seedPresetsOnce,
} from '../src/services/repositories';
import { parsePresetFile, serializePresets } from '../src/services/presetTransfer';
import type { RecentProject } from '../src/types';

async function wipe() {
  await closeDb();
  await new Promise<void>((resolve, reject) => {
    const r = indexedDB.deleteDatabase(DB_NAME);
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error);
  });
}

/** Simulate closing and reopening the app: drop the connection, keep the data. */
async function reopen() {
  await closeDb();
}

describe('IndexedDB persistence', () => {
  beforeEach(wipe);

  it('settings survive a restart and merge with defaults', async () => {
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
    await saveSettings({ ...DEFAULT_SETTINGS, theme: 'dark', defaultQuality: 72 });
    await reopen();
    const s = await loadSettings();
    expect(s.theme).toBe('dark');
    expect(s.defaultQuality).toBe(72);
    expect(s.filenameSuffix).toBe(DEFAULT_SETTINGS.filenameSuffix);
  });

  it('presets: create, edit, duplicate, delete persist across restarts', async () => {
    const [a, b] = buildSamplePresets();
    await savePreset(a);
    await savePreset(b);
    await reopen();
    expect((await listPresets()).map((p) => p.name).sort()).toEqual([a.name, b.name].sort());

    await savePreset({ ...a, name: 'Renamed' });
    const copy = await duplicatePreset(a);
    await deletePreset(b.id);
    await reopen();
    const names = (await listPresets()).map((p) => p.name).sort();
    expect(names).toEqual(['Renamed', `${a.name} (copy)`].sort());
    expect(copy.id).not.toBe(a.id);
  });

  it('seeds sample presets only once', async () => {
    const make = async () => ({ presets: buildSamplePresets(), assets: [] });
    expect(await seedPresetsOnce(make)).toBe(true);
    const n = (await listPresets()).length;
    await reopen();
    expect(await seedPresetsOnce(make)).toBe(false);
    expect((await listPresets()).length).toBe(n);
    expect(n).toBeGreaterThanOrEqual(5);
  });

  it('brand presets are added once, also on installs seeded before them', async () => {
    // An existing install: the general presets were seeded by an older version.
    await seedPresetsOnce(async () => ({ presets: buildSamplePresets(), assets: [] }));
    const before = (await listPresets()).length;
    const brand = async () => ({ presets: buildBrandPresets(), assets: [] });
    expect(await seedPresetsOnce(brand, 'seeded-brand-v1')).toBe(true);
    expect(await seedPresetsOnce(brand, 'seeded-brand-v1')).toBe(false);
    const all = await listPresets();
    expect(all.length).toBe(before + buildBrandPresets().length);
    const logoIds = all.flatMap((p) => p.data.layers ?? []).filter((l) => l.type === 'logo').map((l) => (l as { assetId: string }).assetId);
    expect(new Set(logoIds)).toEqual(new Set([BRAND.inilah.id, BRAND.rimba.id]));
  });

  it('installs that already have the first brand presets also get Infografis and Review', async () => {
    await seedPresetsOnce(async () => ({ presets: buildBrandPresets(), assets: [] }), 'seeded-brand-v1');
    const v2 = async () => ({ presets: buildBrandPresetsV2(), assets: [] });
    expect(await seedPresetsOnce(v2, 'seeded-brand-v2')).toBe(true);
    expect(await seedPresetsOnce(v2, 'seeded-brand-v2')).toBe(false);
    const names = (await listPresets()).map((p) => p.name);
    expect(names).toContain('Inilah Infografis — Logo');
    expect(names).toContain('Inilah Review — Logo');
    expect(names.length).toBe(buildBrandPresets().length + buildBrandPresetsV2().length);
  });

  it('every bundled logo has a brand layer with its own size; colour logos skip the shadow', () => {
    expect(BRAND_LIST.map((b) => b.id)).toEqual([BRAND.inilah.id, BRAND.infografis.id, BRAND.review.id, BRAND.rimba.id]);
    const info = brandLogoLayer(BRAND.infografis.id);
    expect(info).toMatchObject({ name: 'Inilah Infografis', size: 22, opacity: 100 });
    expect(info.shadow?.enabled).toBe(false);
    const review = brandLogoLayer(BRAND.review.id);
    expect(review).toMatchObject({ name: 'Inilah Review', size: 30, opacity: 90 });
    expect(review.shadow?.enabled).toBe(true);
  });

  it('the default watermark is the Inilah.com logo, bottom-right, with a shadow', () => {
    const [layer] = defaultBrandLayers();
    expect(layer).toMatchObject({ type: 'logo', assetId: BRAND.inilah.id, position: { anchor: 'br' } });
    expect(layer.shadow?.enabled).toBe(true);
  });

  it('pruning unused logos never removes the bundled brand logos', async () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });
    await putAsset({ id: BRAND.inilah.id, name: 'inilah.png', type: 'image/png', blob, width: 1, height: 1, createdAt: 1, builtin: '/assets/inilah.png' });
    await putAsset({ id: 'old-upload', name: 'x.png', type: 'image/png', blob, width: 1, height: 1, createdAt: 1 });
    expect(await pruneAssets(new Set())).toBe(1);
    expect(await getAsset(BRAND.inilah.id)).toBeDefined();
    expect(await getAsset('old-upload')).toBeUndefined();
  });

  it('stores logo assets as blobs', async () => {
    await putAsset({ id: 'logo-1', name: 'l.png', type: 'image/png', blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }), width: 10, height: 5, createdAt: 1 });
    await reopen();
    const a = await getAsset('logo-1');
    expect(a?.width).toBe(10);
    expect(new Uint8Array(await a!.blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('recent projects keep metadata; images only with consent and can be forgotten', async () => {
    const rec = (id: string, t: number): RecentProject => ({
      id, tool: 'watermark', name: `${id}.jpg`, width: 10, height: 10, size: 100, updatedAt: t, thumb: null, hasImage: false, config: {},
    });
    await saveRecent(rec('a', 1));
    await saveRecent({ ...rec('b', 2), hasImage: true, thumb: 'data:x' }, new Blob(['img']));
    await reopen();
    expect((await listRecents()).map((r) => r.id)).toEqual(['b', 'a']);
    expect(await getRecentImage('a')).toBeUndefined();
    expect(await getRecentImage('b')).toBeDefined();
    await forgetProjectImages();
    expect(await getRecentImage('b')).toBeUndefined();
    expect((await listRecents()).find((r) => r.id === 'b')).toMatchObject({ hasImage: false, thumb: null });
    await clearRecents();
    expect(await listRecents()).toEqual([]);
  });

  it('recent projects are capped', async () => {
    for (let i = 0; i < 15; i++) {
      await saveRecent({ id: `p${i}`, tool: 'editor', name: 'x', width: 1, height: 1, size: 1, updatedAt: i, thumb: null, hasImage: false, config: {} });
    }
    expect((await listRecents()).length).toBe(12);
  });

  it('records export history', async () => {
    await recordExport({ name: 'batch.zip', count: 3, totalSize: 1000, format: 'JPG', tool: 'batch', destination: 'zip' });
    await reopen();
    const list = await listExports();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'batch.zip', count: 3 });
  });
});

describe('preset import / export', () => {
  it('round-trips presets with their logo assets', async () => {
    const logoBlob = new Blob([new Uint8Array([137, 80, 78, 71, 9, 9])], { type: 'image/png' });
    // Only the Inilah.com presets: they all use one logo asset.
    const presets = buildBrandPresets().filter((p) => p.name.startsWith('Inilah.com'));
    const file = await serializePresets(presets, async (id) =>
      id === BRAND.inilah.id ? { id, name: 'inilah.png', type: 'image/png', blob: logoBlob, width: 64, height: 32, createdAt: 0 } : undefined,
    );
    const json = JSON.parse(JSON.stringify(file));
    const parsed = parsePresetFile(json);
    expect(parsed.presets).toHaveLength(presets.length);
    expect(parsed.presets.map((p) => p.name)).toEqual(presets.map((p) => p.name));
    expect(parsed.presets.every((p, i) => p.id !== presets[i].id)).toBe(true);
    expect(parsed.assets).toHaveLength(1);
    expect(new Uint8Array(await parsed.assets[0].blob.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71, 9, 9]));
    const logoPreset = parsed.presets.find((p) => p.data.layers?.some((l) => l.type === 'logo'));
    expect(logoPreset).toBeDefined();
  });

  it('rejects foreign or empty files', () => {
    expect(() => parsePresetFile({ hello: 1 })).toThrow(/not a PixMark/);
    expect(() => parsePresetFile({ app: 'pixmark-studio', version: 1, presets: [] })).toThrow(/valid presets/);
    expect(() => parsePresetFile({ app: 'pixmark-studio', version: 99, presets: [{}] })).toThrow(/newer version/);
    expect(createLogoLayer('a').type).toBe('logo');
  });
});
