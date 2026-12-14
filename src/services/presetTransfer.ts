import { uid } from '../image-engine/defaults';
import type { AssetRecord, Preset, PresetKind } from '../types';

export const PRESET_FILE_APP = 'pixmark-studio';
export const PRESET_FILE_VERSION = 1;

interface SerializedAsset {
  id: string;
  name: string;
  type: string;
  width: number;
  height: number;
  data: string; // base64
}

export interface PresetFile {
  app: typeof PRESET_FILE_APP;
  version: number;
  exportedAt: string;
  presets: Preset[];
  assets: SerializedAsset[];
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function referencedAssetIds(presets: Preset[]): Set<string> {
  const ids = new Set<string>();
  for (const p of presets) p.data.layers?.forEach((l) => l.type === 'logo' && ids.add(l.assetId));
  return ids;
}

export async function serializePresets(presets: Preset[], getAsset: (id: string) => Promise<AssetRecord | undefined>): Promise<PresetFile> {
  const assets: SerializedAsset[] = [];
  for (const id of referencedAssetIds(presets)) {
    const a = await getAsset(id);
    if (!a) continue;
    assets.push({
      id: a.id,
      name: a.name,
      type: a.type,
      width: a.width,
      height: a.height,
      data: bytesToBase64(new Uint8Array(await a.blob.arrayBuffer())),
    });
  }
  return { app: PRESET_FILE_APP, version: PRESET_FILE_VERSION, exportedAt: new Date().toISOString(), presets, assets };
}

const KINDS: PresetKind[] = ['watermark', 'resize', 'compress', 'convert'];

/** Validate and normalise an imported preset file. Throws a readable error. */
export function parsePresetFile(json: unknown): { presets: Preset[]; assets: AssetRecord[] } {
  const f = json as Partial<PresetFile>;
  if (!f || typeof f !== 'object' || f.app !== PRESET_FILE_APP || !Array.isArray(f.presets)) {
    throw new Error('This is not a PixMark Studio preset file.');
  }
  if ((f.version ?? 0) > PRESET_FILE_VERSION) throw new Error('This preset file was made by a newer version of PixMark Studio.');
  const now = Date.now();
  const presets: Preset[] = f.presets
    .filter((p) => p && typeof p.name === 'string' && KINDS.includes(p.kind) && p.data && typeof p.data === 'object')
    .map((p) => ({
      id: uid('preset'),
      name: p.name.slice(0, 120),
      kind: p.kind,
      description: typeof p.description === 'string' ? p.description.slice(0, 500) : '',
      data: p.data,
      createdAt: now,
      updatedAt: now,
    }));
  if (!presets.length) throw new Error('The file does not contain any valid presets.');
  const assets: AssetRecord[] = (f.assets ?? [])
    .filter((a) => a && typeof a.id === 'string' && typeof a.data === 'string' && /^image\/(png|jpeg|webp)$/.test(a.type))
    .map((a) => ({
      id: a.id,
      name: a.name || 'logo',
      type: a.type,
      width: a.width,
      height: a.height,
      blob: new Blob([base64ToBytes(a.data)], { type: a.type }),
      createdAt: now,
    }));
  return { presets, assets };
}
