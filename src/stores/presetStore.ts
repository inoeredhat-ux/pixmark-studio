import { create } from 'zustand';
import { uid } from '../image-engine/defaults';
import { parsePresetFile, serializePresets } from '../services/presetTransfer';
import {
  deletePreset,
  duplicatePreset,
  getAsset,
  listPresets,
  putAsset,
  savePreset,
} from '../services/repositories';
import { downloadBlob } from '../services/save';
import type { Preset, PresetData, PresetKind, Route } from '../types';
import { toast, useApp } from './appStore';
import { useCompressTool, useConvertTool, useResizeTool } from './toolStores';
import { useWatermark } from './watermarkStore';

interface PresetState {
  presets: Preset[];
  loaded: boolean;
  /** Preset currently being edited in a tool (enables "Update preset"). */
  editing: { id: string; kind: PresetKind } | null;
  load(): Promise<void>;
  create(name: string, kind: PresetKind, data: PresetData, description?: string): Promise<Preset>;
  update(p: Preset): Promise<void>;
  remove(id: string): Promise<void>;
  duplicate(p: Preset): Promise<void>;
  apply(p: Preset, target?: Route): Promise<void>;
  edit(p: Preset): Promise<void>;
  stopEditing(): void;
  exportPresets(ids?: string[]): Promise<void>;
  importFile(file: File): Promise<number>;
}

export const KIND_TARGET: Record<PresetKind, Route> = {
  watermark: 'batch',
  resize: 'resize',
  compress: 'compress',
  convert: 'convert',
};

export const KIND_LABEL: Record<PresetKind, string> = {
  watermark: 'Watermark',
  resize: 'Resize',
  compress: 'Compress',
  convert: 'Convert',
};

async function loadIntoTool(p: Preset) {
  const d = structuredClone(p.data);
  switch (p.kind) {
    case 'watermark':
      if (d.layers) await useWatermark.getState().setLayers(d.layers);
      if (d.output) useWatermark.getState().setOutput(d.output);
      break;
    case 'resize':
      useResizeTool.getState().replace(d);
      break;
    case 'compress':
      useCompressTool.getState().replace(d);
      break;
    case 'convert':
      useConvertTool.getState().replace(d);
      break;
  }
}

export const usePresets = create<PresetState>((set, get) => ({
  presets: [],
  loaded: false,
  editing: null,

  async load() {
    try {
      set({ presets: await listPresets(), loaded: true });
    } catch {
      set({ loaded: true });
    }
  },

  async create(name, kind, data, description = '') {
    const now = Date.now();
    const p: Preset = { id: uid('preset'), name: name.trim() || 'Untitled preset', kind, description, data: structuredClone(data), createdAt: now, updatedAt: now };
    await savePreset(p);
    await get().load();
    toast('success', `Preset “${p.name}” saved.`);
    return p;
  },

  async update(p) {
    await savePreset(p);
    await get().load();
  },

  async remove(id) {
    await deletePreset(id);
    if (get().editing?.id === id) set({ editing: null });
    await get().load();
  },

  async duplicate(p) {
    await duplicatePreset(p);
    await get().load();
  },

  async apply(p, target) {
    await loadIntoTool(p);
    set({ editing: null });
    useApp.getState().navigate(target ?? KIND_TARGET[p.kind]);
    toast('info', `Preset “${p.name}” applied.`);
  },

  async edit(p) {
    await loadIntoTool(p);
    set({ editing: { id: p.id, kind: p.kind } });
    useApp.getState().navigate(p.kind === 'watermark' ? 'watermark' : KIND_TARGET[p.kind]);
  },

  stopEditing() {
    set({ editing: null });
  },

  async exportPresets(ids) {
    const list = ids?.length ? get().presets.filter((p) => ids.includes(p.id)) : get().presets;
    if (!list.length) {
      toast('info', 'No presets to export.');
      return;
    }
    const file = await serializePresets(list, getAsset);
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `pixmark-presets-${new Date().toISOString().slice(0, 10)}.json`);
    toast('success', `Exported ${list.length} preset${list.length > 1 ? 's' : ''}.`);
  },

  async importFile(file) {
    let json: unknown;
    try {
      json = JSON.parse(await file.text());
    } catch {
      throw new Error('The file is not valid JSON.');
    }
    const { presets, assets } = parsePresetFile(json);
    for (const a of assets) {
      if (!(await getAsset(a.id))) await putAsset(a);
    }
    for (const p of presets) await savePreset(p);
    await get().load();
    return presets.length;
  },
}));
