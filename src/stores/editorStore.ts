import { create } from 'zustand';
import { defaultEditOps, defaultOutput } from '../image-engine/defaults';
import type { EditOps, OutputOptions } from '../image-engine/types';
import { closeSource, loadSource, type SourceImage } from '../services/imageLoader';
import { toast, useApp } from './appStore';

const HISTORY_LIMIT = 60;

interface EditorState {
  source: SourceImage | null;
  loading: boolean;
  ops: EditOps;
  past: EditOps[];
  future: EditOps[];
  /** Ops before an in-progress slider drag (non-destructive history). */
  pendingBase: EditOps | null;
  output: OutputOptions;
  projectId: string | null;

  load(file: File): Promise<boolean>;
  close(): void;
  /** Apply a change. `transient` changes (slider drags) are grouped into one undo step. */
  change(update: (ops: EditOps) => EditOps, transient?: boolean): void;
  commit(): void;
  undo(): void;
  redo(): void;
  reset(): void;
  setOps(ops: EditOps): void;
  setOutput(patch: Partial<OutputOptions>): void;
  setProjectId(id: string | null): void;
}

let commitTimer: ReturnType<typeof setTimeout> | null = null;

function same(a: EditOps, b: EditOps) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export const useEditor = create<EditorState>((set, get) => ({
  source: null,
  loading: false,
  ops: defaultEditOps(),
  past: [],
  future: [],
  pendingBase: null,
  output: { ...defaultOutput(), format: 'original', quality: 92 },
  projectId: null,

  async load(file) {
    set({ loading: true });
    try {
      const src = await loadSource(file, useApp.getState().settings.previewMaxSize);
      closeSource(get().source);
      set({ source: src, loading: false, ops: defaultEditOps(), past: [], future: [], pendingBase: null, projectId: null });
      useApp.getState().setActiveWork('editor', true);
      return true;
    } catch (e) {
      set({ loading: false });
      toast('error', (e as Error).message || 'Could not open the image.');
      return false;
    }
  },

  close() {
    closeSource(get().source);
    set({ source: null, ops: defaultEditOps(), past: [], future: [], pendingBase: null, projectId: null });
    useApp.getState().setActiveWork('editor', false);
  },

  change(update, transient = false) {
    const current = get().ops;
    const next = update(structuredClone(current));
    if (transient) {
      set({ ops: next, pendingBase: get().pendingBase ?? current });
      if (commitTimer) clearTimeout(commitTimer);
      commitTimer = setTimeout(() => get().commit(), 450);
      return;
    }
    get().commit();
    if (same(next, get().ops)) return;
    set({ ops: next, past: [...get().past, get().ops].slice(-HISTORY_LIMIT), future: [] });
  },

  commit() {
    if (commitTimer) {
      clearTimeout(commitTimer);
      commitTimer = null;
    }
    const base = get().pendingBase;
    if (!base) return;
    if (same(base, get().ops)) {
      set({ pendingBase: null });
      return;
    }
    set({ past: [...get().past, base].slice(-HISTORY_LIMIT), future: [], pendingBase: null });
  },

  undo() {
    get().commit();
    const past = get().past;
    if (!past.length) return;
    set({ ops: past[past.length - 1], past: past.slice(0, -1), future: [get().ops, ...get().future] });
  },

  redo() {
    get().commit();
    const [next, ...rest] = get().future;
    if (!next) return;
    set({ ops: next, past: [...get().past, get().ops], future: rest });
  },

  reset() {
    get().change(() => defaultEditOps());
  },

  setOps(ops) {
    set({ ops: structuredClone(ops), past: [], future: [], pendingBase: null });
  },

  setOutput(patch) {
    set({ output: { ...get().output, ...patch } });
  },

  setProjectId(projectId) {
    set({ projectId });
  },
}));
