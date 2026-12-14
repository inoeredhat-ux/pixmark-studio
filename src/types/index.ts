import type { EditOps, OutputFormat, OutputOptions, ResizeOps, WatermarkLayer } from '../image-engine/types';

export type Route =
  | 'dashboard'
  | 'watermark'
  | 'batch'
  | 'resize'
  | 'compress'
  | 'convert'
  | 'editor'
  | 'presets'
  | 'settings';

export type ThemeMode = 'system' | 'light' | 'dark';
export type SaveMode = 'download' | 'folder';

export interface AppSettings {
  theme: ThemeMode;
  defaultFormat: OutputFormat;
  defaultQuality: number;
  /** Tokens: {name} {index} {date} {width} {height} {format} */
  filenamePattern: string;
  filenameSuffix: string;
  concurrency: number;
  /** Longest side of editing preview proxies, px. */
  previewMaxSize: number;
  /** Opt-in: keep original images of recent projects in IndexedDB. */
  rememberProjectImages: boolean;
  /** Where batch / single exports go by default. */
  saveMode: SaveMode;
  autoCheckUpdates: boolean;
}

export type PresetKind = 'watermark' | 'resize' | 'compress' | 'convert';

export interface PresetData {
  layers?: WatermarkLayer[];
  resize?: ResizeOps;
  output?: OutputOptions;
}

export interface Preset {
  id: string;
  name: string;
  kind: PresetKind;
  description: string;
  data: PresetData;
  createdAt: number;
  updatedAt: number;
}

export interface AssetRecord {
  id: string;
  name: string;
  type: string;
  blob: Blob;
  width: number;
  height: number;
  createdAt: number;
  /** For logos bundled with the app: the bundled file URL (changes when the logo is updated). */
  builtin?: string;
}

export interface RecentProject {
  id: string;
  tool: 'watermark' | 'editor';
  name: string;
  width: number;
  height: number;
  size: number;
  updatedAt: number;
  /** Only stored when the user opted in to remembering images. */
  thumb: string | null;
  hasImage: boolean;
  config: { layers?: WatermarkLayer[]; edit?: EditOps };
}

export interface ExportRecord {
  id: string;
  name: string;
  count: number;
  totalSize: number;
  format: string;
  tool: string;
  date: number;
  destination: 'download' | 'zip' | 'folder' | 'share';
}

export interface ToastMessage {
  id: number;
  kind: 'info' | 'success' | 'warning' | 'error';
  text: string;
}
