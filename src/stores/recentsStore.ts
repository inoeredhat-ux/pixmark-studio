import { create } from 'zustand';
import { uid } from '../image-engine/defaults';
import type { EditOps, WatermarkLayer } from '../image-engine/types';
import { thumbDataUrl, type SourceImage } from '../services/imageLoader';
import {
  clearExports,
  clearRecents,
  deleteRecent,
  listExports,
  listRecents,
  recordExport,
  saveRecent,
} from '../services/repositories';
import type { ExportRecord, RecentProject } from '../types';
import { useApp } from './appStore';

interface RecentsState {
  recents: RecentProject[];
  exports: ExportRecord[];
  load(): Promise<void>;
  /** Create or update the recent-project entry for an editing session. Returns its id. */
  touchProject(
    id: string | null,
    tool: RecentProject['tool'],
    source: SourceImage,
    config: { layers?: WatermarkLayer[]; edit?: EditOps },
  ): Promise<string>;
  removeProject(id: string): Promise<void>;
  clearProjects(): Promise<void>;
  addExport(rec: Omit<ExportRecord, 'id' | 'date'>): Promise<void>;
  clearExportHistory(): Promise<void>;
}

export const useRecents = create<RecentsState>((set, get) => ({
  recents: [],
  exports: [],

  async load() {
    try {
      const [recents, exports] = await Promise.all([listRecents(), listExports()]);
      set({ recents, exports });
    } catch {
      /* storage unavailable */
    }
  },

  async touchProject(id, tool, source, config) {
    const consent = useApp.getState().settings.rememberProjectImages;
    const projectId = id ?? uid('proj');
    const existing = get().recents.find((r) => r.id === projectId);
    let thumb: string | null = existing?.thumb ?? null;
    if (consent && !thumb) thumb = await thumbDataUrl(source.preview).catch(() => null);
    const rec: RecentProject = {
      id: projectId,
      tool,
      name: source.name,
      width: source.width,
      height: source.height,
      size: source.size,
      updatedAt: Date.now(),
      thumb: consent ? thumb : null,
      hasImage: consent,
      config: structuredClone(config),
    };
    try {
      await saveRecent(rec, consent && !existing?.hasImage ? source.file : null);
      await get().load();
    } catch {
      /* quota exceeded or storage unavailable: recent list is best-effort */
    }
    return projectId;
  },

  async removeProject(id) {
    await deleteRecent(id);
    await get().load();
  },

  async clearProjects() {
    await clearRecents();
    await get().load();
  },

  async addExport(rec) {
    try {
      await recordExport(rec);
      await get().load();
    } catch {
      /* best-effort */
    }
  },

  async clearExportHistory() {
    await clearExports();
    await get().load();
  },
}));
