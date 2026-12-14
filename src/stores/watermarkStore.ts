import { create } from 'zustand';
import { sniffBlob } from '../image-engine/conversion/format';
import { brandLogoLayer, defaultBrandLayers, isBrandAssetId } from '../features/brand/brand';
import { resolveAsset } from '../features/brand/brandLogos';
import { createLogoLayer, createTextLayer, defaultOutput, uid } from '../image-engine/defaults';
import type { AssetMap, LogoLayer, OutputOptions, WatermarkLayer } from '../image-engine/types';
import { closeSource, loadSource, type SourceImage } from '../services/imageLoader';
import { getPref, putAsset, setPref } from '../services/repositories';
import type { AssetRecord } from '../types';
import { toast, useApp } from './appStore';

export interface LoadedAsset {
  id: string;
  name: string;
  blob: Blob;
  bitmap: ImageBitmap;
  width: number;
  height: number;
}

interface WatermarkState {
  source: SourceImage | null;
  loading: boolean;
  layers: WatermarkLayer[];
  selectedId: string | null;
  assets: Record<string, LoadedAsset>;
  output: OutputOptions;
  /** Recent-project id of the current session. */
  projectId: string | null;

  loadImage(file: File): Promise<boolean>;
  clearImage(): void;
  addText(): void;
  addLogo(file: File): Promise<void>;
  addLogoFromAsset(id: string, partial?: Partial<LogoLayer>): Promise<void>;
  updateLayer(id: string, patch: Partial<WatermarkLayer>): void;
  removeLayer(id: string): void;
  duplicateLayer(id: string): void;
  moveLayer(id: string, dir: -1 | 1): void;
  select(id: string | null): void;
  setLayers(layers: WatermarkLayer[]): Promise<void>;
  setOutput(patch: Partial<OutputOptions>): void;
  ensureAssets(ids: string[]): Promise<void>;
  assetMap(): AssetMap;
  assetBlobs(): { id: string; blob: Blob }[];
  setProjectId(id: string | null): void;
}

const LAYERS_PREF = 'watermark-layers';

async function decodeAsset(rec: { id: string; name: string; blob: Blob }): Promise<LoadedAsset> {
  const full = await createImageBitmap(rec.blob);
  let bitmap = full;
  // Logos are drawn small in previews; keep memory low for huge logo files.
  if (Math.max(full.width, full.height) > 1200) {
    const s = 1200 / Math.max(full.width, full.height);
    bitmap = await createImageBitmap(full, { resizeWidth: Math.round(full.width * s), resizeHeight: Math.round(full.height * s), resizeQuality: 'high' });
  }
  const loaded: LoadedAsset = { id: rec.id, name: rec.name, blob: rec.blob, bitmap, width: full.width, height: full.height };
  if (bitmap !== full) full.close();
  return loaded;
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

export const useWatermark = create<WatermarkState>((set, get) => {
  const persistLayers = () => {
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => void setPref(LAYERS_PREF, get().layers).catch(() => {}), 600);
  };

  return {
    source: null,
    loading: false,
    // New users start with the Inilah.com logo (bottom-right).
    layers: defaultBrandLayers(),
    selectedId: null,
    assets: {},
    output: { ...defaultOutput() },
    projectId: null,

    async loadImage(file) {
      set({ loading: true });
      try {
        const src = await loadSource(file, useApp.getState().settings.previewMaxSize);
        closeSource(get().source);
        set({ source: src, loading: false, projectId: null });
        useApp.getState().setActiveWork('watermark', true);
        return true;
      } catch (e) {
        set({ loading: false });
        toast('error', (e as Error).message || 'Could not open the image.');
        return false;
      }
    },

    clearImage() {
      closeSource(get().source);
      set({ source: null, projectId: null });
      useApp.getState().setActiveWork('watermark', false);
    },

    addText() {
      const n = get().layers.filter((l) => l.type === 'text').length + 1;
      const layer = createTextLayer({ name: `Text ${n}`, position: { anchor: 'cc', custom: null, marginX: 3, marginY: 3 } });
      set({ layers: [...get().layers, layer], selectedId: layer.id });
      persistLayers();
    },

    async addLogo(file) {
      const fmt = await sniffBlob(file);
      if (fmt !== 'png' && fmt !== 'jpeg' && fmt !== 'webp') {
        toast('error', 'Logo must be a PNG, JPG or WebP image.');
        return;
      }
      try {
        const id = uid('asset');
        const loaded = await decodeAsset({ id, name: file.name, blob: file });
        const rec: AssetRecord = { id, name: file.name, type: file.type || `image/${fmt}`, blob: file, width: loaded.width, height: loaded.height, createdAt: Date.now() };
        await putAsset(rec).catch(() => {});
        const layer = createLogoLayer(id, { name: file.name.replace(/\.[^.]+$/, '').slice(0, 30) || 'Logo' });
        set({ assets: { ...get().assets, [id]: loaded }, layers: [...get().layers, layer], selectedId: layer.id });
        persistLayers();
      } catch {
        toast('error', 'The logo image could not be decoded.');
      }
    },

    async addLogoFromAsset(id, partial = {}) {
      await get().ensureAssets([id]);
      if (!get().assets[id]) return;
      const layer = isBrandAssetId(id)
        ? brandLogoLayer(id, partial)
        : createLogoLayer(id, { name: get().assets[id].name.replace(/\.[^.]+$/, ''), ...partial });
      set({ layers: [...get().layers, layer], selectedId: layer.id });
      persistLayers();
    },

    updateLayer(id, patch) {
      set({ layers: get().layers.map((l) => (l.id === id ? ({ ...l, ...patch } as WatermarkLayer) : l)) });
      persistLayers();
    },

    removeLayer(id) {
      const layers = get().layers.filter((l) => l.id !== id);
      set({ layers, selectedId: get().selectedId === id ? (layers[layers.length - 1]?.id ?? null) : get().selectedId });
      persistLayers();
    },

    duplicateLayer(id) {
      const l = get().layers.find((x) => x.id === id);
      if (!l) return;
      const copy = { ...structuredClone(l), id: uid(l.type === 'text' ? 'txt' : 'logo'), name: `${l.name} copy` } as WatermarkLayer;
      if (copy.position.custom) copy.position.custom = { x: Math.min(0.95, copy.position.custom.x + 0.04), y: Math.min(0.95, copy.position.custom.y + 0.04) };
      set({ layers: [...get().layers, copy], selectedId: copy.id });
      persistLayers();
    },

    moveLayer(id, dir) {
      const layers = [...get().layers];
      const i = layers.findIndex((l) => l.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= layers.length) return;
      [layers[i], layers[j]] = [layers[j], layers[i]];
      set({ layers });
      persistLayers();
    },

    select(id) {
      set({ selectedId: id });
    },

    async setLayers(layers) {
      const copy = structuredClone(layers);
      await get().ensureAssets(copy.filter((l) => l.type === 'logo').map((l) => (l as { assetId: string }).assetId));
      set({ layers: copy, selectedId: copy[0]?.id ?? null });
      persistLayers();
    },

    setOutput(patch) {
      set({ output: { ...get().output, ...patch } });
    },

    async ensureAssets(ids) {
      const missing = [...new Set(ids)].filter((id) => !get().assets[id]);
      if (!missing.length) return;
      const loaded: Record<string, LoadedAsset> = {};
      for (const id of missing) {
        try {
          const rec = await resolveAsset(id);
          if (rec) loaded[id] = await decodeAsset(rec);
        } catch {
          /* missing asset: the logo layer will be skipped */
        }
      }
      set({ assets: { ...get().assets, ...loaded } });
      const lost = missing.filter((id) => !loaded[id]);
      if (lost.length) toast('warning', 'A logo used by this watermark is no longer available. Re-import it.');
    },

    assetMap() {
      const m: AssetMap = new Map();
      for (const a of Object.values(get().assets)) m.set(a.id, a.bitmap);
      return m;
    },

    assetBlobs() {
      const used = new Set(get().layers.filter((l) => l.type === 'logo').map((l) => (l as { assetId: string }).assetId));
      return Object.values(get().assets)
        .filter((a) => used.has(a.id))
        .map((a) => ({ id: a.id, blob: a.blob }));
    },

    setProjectId(projectId) {
      set({ projectId });
    },
  };
});

/** Restore the last-used watermark layers (so the studio and batch keep the user's design). */
export async function restoreWatermarkLayers(): Promise<void> {
  try {
    const layers = await getPref<WatermarkLayer[]>(LAYERS_PREF);
    if (layers && Array.isArray(layers) && layers.length) {
      await useWatermark.getState().setLayers(layers);
      return;
    }
  } catch {
    /* ignore */
  }
  // No saved design: load the logo(s) of the default watermark.
  const st = useWatermark.getState();
  await st.ensureAssets(st.layers.filter((l): l is LogoLayer => l.type === 'logo').map((l) => l.assetId));
}
