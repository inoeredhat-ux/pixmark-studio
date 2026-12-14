import { useState, type ReactNode } from 'react';
import { Icon, Logo } from '../components/Icon';
import { BottomSheet, confirmDialog } from '../components/overlays';
import { useApp } from '../stores/appStore';
import type { Route } from '../types';
import { NAV, navItem } from './nav';

export function StatusPill() {
  const online = useApp((s) => s.online);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
        online ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
      }`}
      title={online ? 'Online — everything still runs locally' : 'Offline — all tools keep working'}
      role="status"
    >
      <Icon name={online ? 'wifi' : 'wifiOff'} size={14} />
      {online ? 'Online' : 'Offline'}
    </span>
  );
}

function UpdateBanner() {
  const { updateAvailable, applyUpdate, activeWork } = useApp();
  if (!updateAvailable || !applyUpdate) return null;
  const busy = Object.keys(activeWork).length > 0;
  return (
    <div className="flex flex-wrap items-center gap-3 bg-navy-900 px-4 py-2 text-sm text-white">
      <Icon name="refresh" size={16} />
      <span className="flex-1">
        A new version of PixMark Studio is ready.{' '}
        {busy ? 'It will not interrupt your current work — update when you are done.' : 'Reload to use it.'}
      </span>
      <button
        className="btn min-h-8 bg-white/15 px-3 text-white hover:bg-white/25"
        onClick={async () => {
          if (busy && !(await confirmDialog({ title: 'Update now?', message: 'Reloading will close the images you are currently editing or processing. Unsaved work will be lost.', confirmLabel: 'Reload and update', danger: true }))) return;
          await applyUpdate();
        }}
      >
        Update now
      </button>
      <button className="text-white/70 hover:text-white" onClick={() => useApp.getState().setUpdate({ updateAvailable: false })} aria-label="Later">
        Later
      </button>
    </div>
  );
}

function SidebarLink({ route, active }: { route: Route; active: boolean }) {
  const item = navItem(route);
  const navigate = useApp((s) => s.navigate);
  return (
    <a
      href={`#/${route}`}
      onClick={(e) => {
        e.preventDefault();
        navigate(route);
      }}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium ${
        active ? 'bg-accent-500 text-white' : 'text-ink-300 hover:bg-white/8 hover:text-white'
      }`}
    >
      <Icon name={item.icon} size={18} />
      {item.label}
    </a>
  );
}

const MOBILE_MAIN: Route[] = ['dashboard', 'watermark', 'batch', 'editor'];

export function Shell({ children }: { children: ReactNode }) {
  const route = useApp((s) => s.route);
  const navigate = useApp((s) => s.navigate);
  const installPrompt = useApp((s) => s.installPrompt);
  const [moreOpen, setMoreOpen] = useState(false);
  const current = navItem(route);

  return (
    <div className="flex h-full">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col bg-navy-900 px-3 py-4 lg:flex dark:bg-navy-950">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <Logo size={34} />
          <div className="leading-tight">
            <div className="font-semibold text-white">PixMark Studio</div>
            <div className="text-[11px] text-ink-400">Offline photo toolkit</div>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
          {NAV.filter((n) => n.route !== 'settings').map((n) => (
            <SidebarLink key={n.route} route={n.route} active={route === n.route} />
          ))}
        </nav>
        <div className="flex flex-col gap-2">
          {installPrompt && (
            <button
              className="btn border border-white/15 text-white hover:bg-white/10"
              onClick={async () => {
                await installPrompt.prompt();
                await installPrompt.userChoice;
                useApp.getState().setInstallPrompt(null);
              }}
            >
              <Icon name="install" size={18} /> Install app
            </button>
          )}
          <SidebarLink route="settings" active={route === 'settings'} />
          <div className="px-3 pt-1">
            <StatusPill />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <UpdateBanner />
        {/* Mobile header */}
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-ink-200 bg-white px-3 lg:hidden dark:border-ink-800 dark:bg-ink-850">
          <Logo size={30} />
          <h1 className="flex-1 truncate text-base font-semibold">{route === 'dashboard' ? 'PixMark Studio' : current.label}</h1>
          <StatusPill />
          <button className="btn btn-ghost btn-icon" onClick={() => navigate('settings')} aria-label="Settings">
            <Icon name="settings" />
          </button>
        </header>
        <main className="relative min-h-0 flex-1 overflow-hidden pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-0">{children}</main>
      </div>

      {/* Mobile bottom navigation */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white lg:hidden dark:border-ink-800 dark:bg-ink-850" aria-label="Main">
        <div className="grid h-16 grid-cols-5">
          {MOBILE_MAIN.map((r) => {
            const item = navItem(r);
            const active = route === r;
            return (
              <button
                key={r}
                onClick={() => {
                  setMoreOpen(false);
                  navigate(r);
                }}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${active ? 'text-accent-500' : 'text-ink-500 dark:text-ink-400'}`}
              >
                <Icon name={item.icon} size={22} />
                {item.short}
              </button>
            );
          })}
          <button
            onClick={() => setMoreOpen(!moreOpen)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              moreOpen || !MOBILE_MAIN.includes(route) ? 'text-accent-500' : 'text-ink-500 dark:text-ink-400'
            }`}
            aria-expanded={moreOpen}
          >
            <Icon name="grid" size={22} />
            Tools
          </button>
        </div>
      </nav>
      <BottomSheet open={moreOpen} onClose={() => setMoreOpen(false)} title="All tools">
        <div className="grid grid-cols-3 gap-2 p-3">
          {NAV.filter((n) => !MOBILE_MAIN.includes(n.route)).map((n) => (
            <button
              key={n.route}
              onClick={() => {
                setMoreOpen(false);
                navigate(n.route);
              }}
              className={`flex flex-col items-center gap-2 rounded-xl p-3 text-xs font-medium ${route === n.route ? 'bg-accent-500/10 text-accent-600' : 'bg-ink-100 dark:bg-ink-800'}`}
            >
              <Icon name={n.icon} size={24} />
              {n.short}
            </button>
          ))}
          {installPrompt && (
            <button
              onClick={async () => {
                await installPrompt.prompt();
                useApp.getState().setInstallPrompt(null);
              }}
              className="flex flex-col items-center gap-2 rounded-xl bg-accent-500 p-3 text-xs font-medium text-white"
            >
              <Icon name="install" size={24} />
              Install
            </button>
          )}
        </div>
      </BottomSheet>
    </div>
  );
}
