import { useApp } from '../stores/appStore';

const UPDATE_CHECK_MS = 60 * 60 * 1000;

/**
 * Register the service worker. Updates are detected automatically while
 * online but NEVER applied silently: the new version waits until the user
 * chooses to reload, so an active editing session is never interrupted.
 */
export async function initPwa(): Promise<void> {
  const app = useApp.getState();

  // Online / offline status
  const onOnline = () => {
    useApp.getState().setOnline(true);
    if (useApp.getState().settings.autoCheckUpdates) void useApp.getState().checkForUpdate?.();
  };
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', () => useApp.getState().setOnline(false));

  // Install prompt (Chromium desktop & Android)
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    useApp.getState().setInstallPrompt(e as Parameters<typeof app.setInstallPrompt>[0]);
  });
  window.addEventListener('appinstalled', () => {
    useApp.getState().setInstallPrompt(null);
    useApp.getState().setInstalled(true);
    useApp.getState().toast('success', 'PixMark Studio was installed. You can now open it from your apps, even offline.');
  });
  if (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone) {
    useApp.getState().setInstalled(true);
  }

  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;

  try {
    const { registerSW } = await import('virtual:pwa-register');
    let registration: ServiceWorkerRegistration | undefined;
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        useApp.getState().setUpdate({ updateAvailable: true });
      },
      onOfflineReady() {
        useApp.getState().setUpdate({ offlineReady: true });
        useApp.getState().toast('success', 'Ready to work offline. All app files are cached on this device.');
      },
      onRegisteredSW(_url, r) {
        registration = r;
        if (r) {
          setInterval(() => {
            if (navigator.onLine && useApp.getState().settings.autoCheckUpdates) void r.update().catch(() => {});
          }, UPDATE_CHECK_MS);
        }
      },
      onRegisterError() {
        useApp.getState().toast('warning', 'Offline mode could not be enabled in this browser.');
      },
    });
    useApp.getState().setUpdate({
      applyUpdate: () => updateSW(true),
      checkForUpdate: async () => {
        if (!navigator.onLine) return;
        await registration?.update().catch(() => {});
      },
    });
  } catch {
    /* service worker module unavailable */
  }
}

/** Ask the browser to keep our storage (presets, settings) from being evicted. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export async function storageEstimate(): Promise<{ usage: number; quota: number; persisted: boolean } | null> {
  try {
    const [est, persisted] = await Promise.all([navigator.storage.estimate(), navigator.storage.persisted?.() ?? false]);
    return { usage: est.usage ?? 0, quota: est.quota ?? 0, persisted };
  } catch {
    return null;
  }
}
