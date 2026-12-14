import { lazy, Suspense, useEffect } from 'react';
import { DialogHost, Toasts } from '../components/overlays';
import { buildBrandPresets, buildBrandPresetsV2 } from '../features/brand/brand';
import { ensureBrandAssets } from '../features/brand/brandLogos';
import { buildSamplePresets } from '../features/presets/samplePresets';
import { pruneAssets, seedPresetsOnce } from '../services/repositories';
import { initPwa } from '../services/pwa';
import { routeFromHash, useApp } from '../stores/appStore';
import { useEditor } from '../stores/editorStore';
import { usePresets } from '../stores/presetStore';
import { queues } from '../stores/queueStore';
import { useRecents } from '../stores/recentsStore';
import { restoreWatermarkLayers, useWatermark } from '../stores/watermarkStore';
import type { Route } from '../types';
import { Shell } from './Shell';

// Feature screens are code-split and loaded on demand (all chunks are precached for offline use).
const pages: Record<Route, React.LazyExoticComponent<() => React.JSX.Element>> = {
  dashboard: lazy(() => import('../features/dashboard/Dashboard')),
  watermark: lazy(() => import('../features/watermark/WatermarkStudio')),
  batch: lazy(() => import('../features/batch-watermark/BatchWatermark')),
  resize: lazy(() => import('../features/resize/Resizer')),
  compress: lazy(() => import('../features/compress/Compressor')),
  convert: lazy(() => import('../features/convert/Converter')),
  editor: lazy(() => import('../features/photo-editor/PhotoEditor')),
  presets: lazy(() => import('../features/presets/PresetManager')),
  settings: lazy(() => import('../features/settings/Settings')),
};

function useTheme() {
  const theme = useApp((s) => s.settings.theme);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#060f22' : '#0b1b3a');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

async function bootstrap() {
  await useApp.getState().loadSettings();
  // Export defaults from Settings seed the single-image tools.
  const { defaultFormat, defaultQuality } = useApp.getState().settings;
  useWatermark.getState().setOutput({ format: defaultFormat, quality: defaultQuality });
  useEditor.getState().setOutput({ format: defaultFormat, quality: defaultQuality });
  try {
    // Bundled Inilah.com / Suara Dari Rimba logos, then the built-in presets.
    await ensureBrandAssets();
    await seedPresetsOnce(async () => ({ presets: buildSamplePresets(), assets: [] }));
    // Separate key so installs from before the brand logos also get these presets.
    await seedPresetsOnce(async () => ({ presets: buildBrandPresets(), assets: [] }), 'seeded-brand-v1');
    await seedPresetsOnce(async () => ({ presets: buildBrandPresetsV2(), assets: [] }), 'seeded-brand-v2');
  } catch {
    /* storage unavailable; app still works without presets (brand logos load from the bundle) */
  }
  await Promise.all([usePresets.getState().load(), useRecents.getState().load(), restoreWatermarkLayers()]);
  // Drop logo assets no longer referenced anywhere.
  const keep = new Set<string>();
  useWatermark.getState().layers.forEach((l) => l.type === 'logo' && keep.add(l.assetId));
  useRecents.getState().recents.forEach((r) => r.config.layers?.forEach((l) => l.type === 'logo' && keep.add(l.assetId)));
  void pruneAssets(keep).catch(() => {});
  registerFileHandler();
}

/** Installed desktop PWA: "Open with PixMark Studio" from the OS file manager. */
function registerFileHandler() {
  const lq = (window as { launchQueue?: { setConsumer(cb: (p: { files: { getFile(): Promise<File> }[] }) => void): void } }).launchQueue;
  lq?.setConsumer(async (params) => {
    if (!params.files?.length) return;
    const files = await Promise.all(params.files.map((h) => h.getFile()));
    if (files.length === 1) {
      if (await useWatermark.getState().loadImage(files[0])) useApp.getState().navigate('watermark');
    } else {
      await queues.batch.getState().addFiles(files);
      useApp.getState().navigate('batch');
    }
  });
}

let booted = false;

export default function App() {
  const route = useApp((s) => s.route);
  useTheme();

  useEffect(() => {
    if (booted) return;
    booted = true;
    void bootstrap();
    void initPwa();
    const onHash = () => useApp.getState().setRoute(routeFromHash(location.hash));
    window.addEventListener('hashchange', onHash);
    // Prevent the browser from navigating away when a file is dropped outside a drop zone.
    const prevent = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    window.addEventListener('dragover', prevent);
    window.addEventListener('drop', prevent);
  }, []);

  const Page = pages[route];
  return (
    <>
      <Shell>
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center text-sm text-ink-400" role="status">
              Loading…
            </div>
          }
        >
          <Page />
        </Suspense>
      </Shell>
      <Toasts />
      <DialogHost />
    </>
  );
}
