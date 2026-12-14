import { useEffect, useState } from 'react';
import { Segmented, Select, Slider, Toggle } from '../../components/controls';
import { Icon } from '../../components/Icon';
import { confirmDialog } from '../../components/overlays';
import type { OutputFormat } from '../../image-engine/types';
import { requestPersistentStorage, storageEstimate } from '../../services/pwa';
import { DEFAULT_SETTINGS, forgetProjectImages } from '../../services/repositories';
import { clearOutputDirectory, fsAccessSupported, getOutputDirectory, pickOutputDirectory, type DirHandle } from '../../services/save';
import { toast, useApp } from '../../stores/appStore';
import { useRecents } from '../../stores/recentsStore';
import type { ThemeMode } from '../../types';
import { formatBytes } from '../../utils/format';
import { RECOMMENDED_CONCURRENCY, workersSupported } from '../../workers/pool';
import { FileNameSettings } from '../export/OutputSettings';

function Card({ title, children, icon }: { title: string; children: React.ReactNode; icon: Parameters<typeof Icon>[0]['name'] }) {
  return (
    <section className="card flex flex-col gap-4 p-4 sm:p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <Icon name={icon} size={18} className="text-accent-500" /> {title}
      </h2>
      {children}
    </section>
  );
}

export default function Settings() {
  const { settings, updateSettings, online, updateAvailable, checkForUpdate, applyUpdate, installed, installPrompt } = useApp();
  const [dir, setDir] = useState<DirHandle | null>(null);
  const [storage, setStorage] = useState<Awaited<ReturnType<typeof storageEstimate>>>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    void getOutputDirectory().then(setDir);
    void storageEstimate().then(setStorage);
  }, []);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-8">
        <h1 className="text-2xl font-semibold">Settings</h1>

        <Card title="Appearance" icon="sun">
          <Segmented<ThemeMode>
            label="Theme"
            value={settings.theme}
            onChange={(theme) => void updateSettings({ theme })}
            options={[
              { value: 'system', label: 'System', icon: 'monitor' },
              { value: 'light', label: 'Light', icon: 'sun' },
              { value: 'dark', label: 'Dark', icon: 'moon' },
            ]}
          />
        </Card>

        <Card title="Export defaults" icon="download">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select<OutputFormat>
              label="Default format for new sessions"
              value={settings.defaultFormat}
              options={[
                { value: 'original', label: 'Same as original' },
                { value: 'jpeg', label: 'JPG' },
                { value: 'png', label: 'PNG' },
                { value: 'webp', label: 'WebP' },
              ]}
              onChange={(defaultFormat) => void updateSettings({ defaultFormat })}
            />
            <Slider label="Default quality" value={settings.defaultQuality} min={1} max={100} onChange={(defaultQuality) => void updateSettings({ defaultQuality })} />
          </div>
          <FileNameSettings />
          <div className="flex flex-col gap-2">
            <Segmented
              label="Save exported files to"
              value={settings.saveMode}
              onChange={(saveMode) => void updateSettings({ saveMode })}
              options={[
                { value: 'download', label: 'Downloads folder' },
                { value: 'folder', label: 'Chosen folder' },
              ]}
            />
            {settings.saveMode === 'folder' &&
              (fsAccessSupported() ? (
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-ink-100 p-3 text-sm dark:bg-ink-900">
                  <Icon name="folder" size={18} className="text-ink-400" />
                  <span className="flex-1">{dir ? `Output folder: ${dir.name}` : 'No folder chosen yet'}</span>
                  <button
                    className="btn btn-secondary"
                    onClick={async () => {
                      try {
                        const d = await pickOutputDirectory();
                        if (d) setDir(d);
                      } catch (e) {
                        toast('error', (e as Error).message);
                      }
                    }}
                  >
                    {dir ? 'Change' : 'Choose folder'}
                  </button>
                  {dir && (
                    <button
                      className="btn btn-ghost"
                      onClick={async () => {
                        await clearOutputDirectory();
                        setDir(null);
                      }}
                    >
                      Forget
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-xs text-amber-600">This browser cannot write to folders directly (File System Access API). Files will be downloaded instead.</p>
              ))}
            <p className="text-[11px] text-ink-400">Original files are never modified or overwritten.</p>
          </div>
        </Card>

        <Card title="Performance" icon="sparkle">
          <Slider
            label="Parallel image processing"
            value={settings.concurrency}
            min={1}
            max={6}
            onChange={(concurrency) => void updateSettings({ concurrency })}
            format={(v) => `${v} worker${v > 1 ? 's' : ''}`}
          />
          <p className="-mt-2 text-[11px] text-ink-400">
            Recommended for this device: {RECOMMENDED_CONCURRENCY}. Lower it on phones with little memory or for very large photos.{' '}
            {workersSupported() ? 'Background workers with OffscreenCanvas are active.' : 'This browser lacks OffscreenCanvas in workers; processing runs on the main thread.'}
          </p>
          <Select
            label="Editing preview size"
            value={settings.previewMaxSize}
            options={[
              { value: 1024, label: '1024 px (low memory)' },
              { value: 1600, label: '1600 px (balanced)' },
              { value: 2400, label: '2400 px (sharp, more memory)' },
            ]}
            onChange={(previewMaxSize) => void updateSettings({ previewMaxSize })}
          />
        </Card>

        <Card title="Privacy & storage" icon="lock">
          <p className="text-sm text-ink-500">
            Photos are processed only on this device. Nothing is uploaded, there is no account and no analytics. Settings, presets and recent-project details are stored locally in IndexedDB.
          </p>
          <Toggle
            label="Remember photos of recent projects"
            description="Off by default. When on, the original photo and a thumbnail are kept locally so recent projects reopen instantly."
            checked={settings.rememberProjectImages}
            onChange={async (v) => {
              if (!v) {
                await forgetProjectImages();
                await useRecents.getState().load();
                toast('info', 'Stored project photos were removed.');
              }
              void updateSettings({ rememberProjectImages: v });
            }}
          />
          {storage && (
            <div className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between">
                <span>Storage used by PixMark</span>
                <span className="tabular-nums">
                  {formatBytes(storage.usage)} of {formatBytes(storage.quota)}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-ink-200 dark:bg-ink-800">
                <div className="h-full bg-accent-500" style={{ width: `${Math.min(100, (storage.usage / Math.max(1, storage.quota)) * 100)}%` }} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1 text-xs text-ink-500">{storage.persisted ? 'Storage is persistent (protected from automatic cleanup).' : 'The browser may clear storage when space is low.'}</span>
                {!storage.persisted && (
                  <button
                    className="btn btn-secondary"
                    onClick={async () => {
                      const ok = await requestPersistentStorage();
                      toast(ok ? 'success' : 'info', ok ? 'Storage is now persistent.' : 'The browser declined; installing the app usually allows it.');
                      setStorage(await storageEstimate());
                    }}
                  >
                    Make persistent
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              className="btn btn-secondary"
              onClick={async () => {
                if (await confirmDialog({ title: 'Clear recent projects and export history?', confirmLabel: 'Clear', danger: true })) {
                  await useRecents.getState().clearProjects();
                  await useRecents.getState().clearExportHistory();
                  setStorage(await storageEstimate());
                  toast('success', 'History cleared.');
                }
              }}
            >
              <Icon name="trash" size={16} /> Clear history
            </button>
            <button
              className="btn btn-ghost"
              onClick={async () => {
                if (await confirmDialog({ title: 'Reset all settings?', message: 'Presets are kept.', confirmLabel: 'Reset' })) {
                  await updateSettings(DEFAULT_SETTINGS);
                  toast('success', 'Settings reset.');
                }
              }}
            >
              Reset settings
            </button>
          </div>
        </Card>

        <Card title="App & offline" icon="install">
          <ul className="flex flex-col gap-1.5 text-sm">
            <li className="flex justify-between">
              <span>Version</span>
              <span className="tabular-nums">{__APP_VERSION__}</span>
            </li>
            <li className="flex justify-between">
              <span>Connection</span>
              <span>{online ? 'Online' : 'Offline (all tools still work)'}</span>
            </li>
            <li className="flex justify-between">
              <span>Installed as app</span>
              <span>{installed ? 'Yes' : 'No'}</span>
            </li>
            <li className="flex justify-between">
              <span>Offline cache</span>
              <span>{'serviceWorker' in navigator && navigator.serviceWorker.controller ? 'Active' : 'Not active yet (reload once)'}</span>
            </li>
          </ul>
          <Toggle label="Check for updates automatically" description="Only while online. Updates never interrupt your work." checked={settings.autoCheckUpdates} onChange={(autoCheckUpdates) => void updateSettings({ autoCheckUpdates })} />
          <div className="flex flex-wrap gap-2">
            {installPrompt && (
              <button
                className="btn btn-primary"
                onClick={async () => {
                  await installPrompt.prompt();
                  useApp.getState().setInstallPrompt(null);
                }}
              >
                <Icon name="install" size={16} /> Install PixMark Studio
              </button>
            )}
            {updateAvailable && applyUpdate ? (
              <button className="btn btn-primary" onClick={() => void applyUpdate()}>
                <Icon name="refresh" size={16} /> Install update & reload
              </button>
            ) : (
              <button
                className="btn btn-secondary"
                disabled={!online || !checkForUpdate || checking}
                onClick={async () => {
                  setChecking(true);
                  await checkForUpdate?.();
                  setChecking(false);
                  if (!useApp.getState().updateAvailable) toast('info', 'You are using the latest version.');
                }}
              >
                <Icon name="refresh" size={16} /> {checking ? 'Checking…' : 'Check for updates'}
              </button>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
