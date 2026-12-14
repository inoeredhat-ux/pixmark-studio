import { create } from 'zustand';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../services/repositories';
import type { AppSettings, Route, ToastMessage } from '../types';
import { batchPool } from '../workers/pool';

const ROUTES: Route[] = ['dashboard', 'watermark', 'batch', 'resize', 'compress', 'convert', 'editor', 'presets', 'settings'];

export function routeFromHash(hash: string): Route {
  const r = hash.replace(/^#\/?/, '').split('?')[0] as Route;
  return ROUTES.includes(r) ? r : 'dashboard';
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface AppState {
  route: Route;
  settings: AppSettings;
  settingsLoaded: boolean;
  online: boolean;
  toasts: ToastMessage[];
  updateAvailable: boolean;
  offlineReady: boolean;
  applyUpdate: (() => Promise<void>) | null;
  checkForUpdate: (() => Promise<void>) | null;
  installPrompt: BeforeInstallPromptEvent | null;
  installed: boolean;
  /** Work in progress per area; the update banner never reloads while any is true. */
  activeWork: Record<string, boolean>;

  navigate(route: Route): void;
  setRoute(route: Route): void;
  loadSettings(): Promise<void>;
  updateSettings(patch: Partial<AppSettings>): Promise<void>;
  setOnline(v: boolean): void;
  toast(kind: ToastMessage['kind'], text: string, ms?: number): void;
  dismissToast(id: number): void;
  setUpdate(p: Partial<Pick<AppState, 'updateAvailable' | 'offlineReady' | 'applyUpdate' | 'checkForUpdate'>>): void;
  setInstallPrompt(e: BeforeInstallPromptEvent | null): void;
  setInstalled(v: boolean): void;
  setActiveWork(key: string, active: boolean): void;
}

let toastId = 1;

export const useApp = create<AppState>((set, get) => ({
  route: typeof location !== 'undefined' ? routeFromHash(location.hash) : 'dashboard',
  settings: DEFAULT_SETTINGS,
  settingsLoaded: false,
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  toasts: [],
  updateAvailable: false,
  offlineReady: false,
  applyUpdate: null,
  checkForUpdate: null,
  installPrompt: null,
  installed: false,
  activeWork: {},

  navigate(route) {
    if (location.hash !== `#/${route}`) location.hash = `#/${route}`;
    set({ route });
  },
  setRoute(route) {
    set({ route });
  },
  async loadSettings() {
    try {
      const settings = await loadSettings();
      batchPool.setSize(settings.concurrency);
      set({ settings, settingsLoaded: true });
    } catch {
      set({ settingsLoaded: true });
      get().toast('warning', 'Local storage is unavailable; settings will not be saved.');
    }
  },
  async updateSettings(patch) {
    const settings = { ...get().settings, ...patch };
    set({ settings });
    if (patch.concurrency) batchPool.setSize(patch.concurrency);
    try {
      await saveSettings(settings);
    } catch {
      get().toast('error', 'Could not save settings.');
    }
  },
  setOnline(online) {
    set({ online });
  },
  toast(kind, text, ms = 4500) {
    const id = toastId++;
    set({ toasts: [...get().toasts.slice(-3), { id, kind, text }] });
    if (ms > 0) setTimeout(() => get().dismissToast(id), ms);
  },
  dismissToast(id) {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
  setUpdate(p) {
    set(p);
  },
  setInstallPrompt(installPrompt) {
    set({ installPrompt });
  },
  setInstalled(installed) {
    set({ installed });
  },
  setActiveWork(key, active) {
    const activeWork = { ...get().activeWork };
    if (active) activeWork[key] = true;
    else delete activeWork[key];
    set({ activeWork });
  },
}));

export const toast = (kind: ToastMessage['kind'], text: string, ms?: number) => useApp.getState().toast(kind, text, ms);
