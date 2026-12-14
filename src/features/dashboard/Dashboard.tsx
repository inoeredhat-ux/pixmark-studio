import { useEffect, useState } from 'react';
import { NAV } from '../../app/nav';
import { StatusPill } from '../../app/Shell';
import { Badge, EmptyState } from '../../components/controls';
import { DropZone } from '../../components/DropZone';
import { Icon, Logo } from '../../components/Icon';
import { pickFiles } from '../../services/imageLoader';
import { storageEstimate } from '../../services/pwa';
import { getRecentImage } from '../../services/repositories';
import { createSamplePhoto } from '../../services/sampleAssets';
import { toast, useApp } from '../../stores/appStore';
import { useEditor } from '../../stores/editorStore';
import { KIND_LABEL, usePresets } from '../../stores/presetStore';
import { queues } from '../../stores/queueStore';
import { useRecents } from '../../stores/recentsStore';
import { useWatermark } from '../../stores/watermarkStore';
import type { RecentProject } from '../../types';
import { formatBytes, timeAgo } from '../../utils/format';
import { presetSummary } from '../presets/PresetManager';

async function reopenProject(p: RecentProject) {
  let blob: Blob | undefined;
  if (p.hasImage) blob = await getRecentImage(p.id).catch(() => undefined);
  let file: File | undefined = blob ? new File([blob], p.name, { type: blob.type }) : undefined;
  if (!file) {
    toast('info', `Select “${p.name}” again to continue — photos are not stored unless you enable it in Settings.`, 6000);
    [file] = await pickFiles({ accept: 'image/*' });
    if (!file) return;
  }
  const navigate = useApp.getState().navigate;
  if (p.tool === 'watermark') {
    const wm = useWatermark.getState();
    if (p.config.layers) await wm.setLayers(p.config.layers);
    if (await wm.loadImage(file)) wm.setProjectId(p.id);
    navigate('watermark');
  } else {
    const ed = useEditor.getState();
    if (await ed.load(file)) {
      if (p.config.edit) ed.setOps(p.config.edit);
      ed.setProjectId(p.id);
    }
    navigate('editor');
  }
}

function Stat({ icon, label, value }: { icon: Parameters<typeof Icon>[0]['name']; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-500/10 text-accent-500">
        <Icon name={icon} size={18} />
      </div>
      <div className="min-w-0">
        <div className="text-[11px] text-ink-400">{label}</div>
        <div className="truncate text-sm font-medium">{value}</div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const navigate = useApp((s) => s.navigate);
  const { online, offlineReady, installed, installPrompt } = useApp();
  const { recents, exports, removeProject } = useRecents();
  const presets = usePresets((s) => s.presets);
  const [storage, setStorage] = useState<Awaited<ReturnType<typeof storageEstimate>>>(null);

  useEffect(() => {
    void storageEstimate().then(setStorage);
    void useRecents.getState().load();
  }, []);

  const openFiles = async (files: File[]) => {
    if (!files.length) return;
    if (files.length === 1) {
      if (await useWatermark.getState().loadImage(files[0])) {
        const s = useWatermark.getState();
        s.setProjectId(await useRecents.getState().touchProject(null, 'watermark', s.source!, { layers: s.layers }));
        navigate('watermark');
      }
    } else {
      const n = await queues.batch.getState().addFiles(files);
      if (n) navigate('batch');
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-8">
        {/* Hero */}
        <section className="overflow-hidden rounded-2xl bg-navy-900 text-white">
          <div className="grid gap-6 p-6 sm:p-8 md:grid-cols-[1.2fr_1fr] md:items-center">
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <Logo size={44} />
                <div>
                  <h1 className="text-2xl font-semibold sm:text-3xl">PixMark Studio</h1>
                  <p className="text-sm text-accent-300">Professional Photo Editing. Anywhere. Offline.</p>
                </div>
              </div>
              <p className="max-w-lg text-sm text-ink-300">Watermark, resize, compress, convert and edit photos right on this device. No uploads, no account — it keeps working without an internet connection.</p>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-primary" onClick={async () => openFiles(await pickFiles({ multiple: true, accept: 'image/*' }))}>
                  <Icon name="image" size={18} /> Open photos
                </button>
                <button className="btn bg-white/10 text-white hover:bg-white/20" onClick={() => navigate('batch')}>
                  <Icon name="batch" size={18} /> Batch editing
                </button>
                <button
                  className="btn bg-white/10 text-white hover:bg-white/20"
                  onClick={async () => {
                    await openFiles([await createSamplePhoto()]);
                  }}
                >
                  <Icon name="sparkle" size={18} /> Try a sample
                </button>
              </div>
            </div>
            <div className="hidden md:block">
              <DropZone onFiles={openFiles} title="Drop photos anywhere here" subtitle="One photo opens the Studio, several open Batch mode." compact />
            </div>
          </div>
        </section>

        {/* Status row */}
        <section className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat icon={online ? 'wifi' : 'wifiOff'} label="Connection" value={<StatusPill />} />
          <Stat icon="lock" label="Offline ready" value={offlineReady || navigator.serviceWorker?.controller ? 'Yes — cached on this device' : 'After first full load'} />
          <Stat icon="database" label="Local storage" value={storage ? `${formatBytes(storage.usage)} used${storage.persisted ? ' · persistent' : ''}` : 'Unavailable'} />
          <Stat
            icon="install"
            label="App"
            value={
              installed ? (
                'Installed'
              ) : installPrompt ? (
                <button
                  className="font-medium text-accent-500"
                  onClick={async () => {
                    await installPrompt.prompt();
                    useApp.getState().setInstallPrompt(null);
                  }}
                >
                  Install PixMark Studio
                </button>
              ) : (
                'Use the browser menu to install'
              )
            }
          />
        </section>

        {/* Quick actions */}
        <section>
          <h2 className="mb-3 text-sm font-semibold text-ink-500">Quick actions</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {NAV.filter((n) => n.route !== 'dashboard').map((n) => (
              <button key={n.route} onClick={() => navigate(n.route)} className="card flex flex-col items-start gap-2 p-4 text-left hover:border-accent-400">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-500/10 text-accent-500">
                  <Icon name={n.icon} size={20} />
                </div>
                <div>
                  <div className="text-sm font-semibold">{n.label}</div>
                  <div className="text-xs text-ink-500">{n.description}</div>
                </div>
              </button>
            ))}
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Recent projects */}
          <section className="card flex flex-col">
            <header className="flex items-center justify-between border-b border-ink-200 px-4 py-3 dark:border-ink-800">
              <h2 className="text-sm font-semibold">Recent projects</h2>
              <Badge>{recents.length}</Badge>
            </header>
            {recents.length ? (
              <ul className="divide-y divide-ink-100 dark:divide-ink-800">
                {recents.slice(0, 6).map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                    <div className="checker flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg">
                      {p.thumb ? <img src={p.thumb} alt="" className="h-full w-full object-cover" /> : <Icon name={p.tool === 'watermark' ? 'stamp' : 'editor'} className="text-ink-400" />}
                    </div>
                    <button className="min-w-0 flex-1 text-left" onClick={() => void reopenProject(p)}>
                      <div className="truncate text-sm font-medium">{p.name}</div>
                      <div className="text-xs text-ink-500">
                        {p.tool === 'watermark' ? 'Watermark Studio' : 'Photo Editor'} · {p.width}×{p.height} · {timeAgo(p.updatedAt)}
                      </div>
                    </button>
                    <button className="btn btn-ghost btn-icon" onClick={() => void reopenProject(p)} title="Open" aria-label={`Open ${p.name}`}>
                      <Icon name="right" size={18} />
                    </button>
                    <button className="btn btn-ghost btn-icon" onClick={() => void removeProject(p.id)} title="Remove from list" aria-label={`Remove ${p.name}`}>
                      <Icon name="x" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon="image" title="No recent projects">
                <p className="text-sm text-ink-500">Photos you open in the Studio or Editor appear here.</p>
              </EmptyState>
            )}
          </section>

          {/* Saved presets */}
          <section className="card flex flex-col">
            <header className="flex items-center justify-between border-b border-ink-200 px-4 py-3 dark:border-ink-800">
              <h2 className="text-sm font-semibold">Saved presets</h2>
              <button className="text-xs font-medium text-accent-500" onClick={() => navigate('presets')}>
                Manage
              </button>
            </header>
            {presets.length ? (
              <ul className="divide-y divide-ink-100 dark:divide-ink-800">
                {presets.slice(0, 6).map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{p.name}</span>
                        <Badge tone="blue">{KIND_LABEL[p.kind]}</Badge>
                      </div>
                      <div className="truncate text-xs text-ink-500">{presetSummary(p)}</div>
                    </div>
                    <button className="btn btn-secondary" onClick={() => void usePresets.getState().apply(p)}>
                      Apply
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon="presets" title="No presets yet" />
            )}
          </section>
        </div>

        {/* Recent exports */}
        <section className="card">
          <header className="flex items-center justify-between border-b border-ink-200 px-4 py-3 dark:border-ink-800">
            <h2 className="text-sm font-semibold">Recent exports</h2>
            {exports.length > 0 && (
              <button className="text-xs font-medium text-ink-500 hover:text-ink-800" onClick={() => void useRecents.getState().clearExportHistory()}>
                Clear
              </button>
            )}
          </header>
          {exports.length ? (
            <ul className="divide-y divide-ink-100 dark:divide-ink-800">
              {exports.slice(0, 8).map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <Icon name={e.destination === 'zip' ? 'zip' : e.destination === 'folder' ? 'folder' : e.destination === 'share' ? 'share' : 'download'} size={18} className="text-ink-400" />
                  <span className="min-w-0 flex-1 truncate">{e.name}</span>
                  <span className="hidden text-xs text-ink-500 sm:inline">{e.tool}</span>
                  <span className="text-xs text-ink-500 tabular-nums">
                    {e.count} file{e.count > 1 ? 's' : ''} · {formatBytes(e.totalSize)}
                  </span>
                  <span className="w-20 text-right text-xs text-ink-400">{timeAgo(e.date)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-center text-sm text-ink-400">Nothing exported yet. Only file names and sizes are recorded here.</p>
          )}
        </section>
      </div>
    </div>
  );
}
