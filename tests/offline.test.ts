/**
 * Offline application loading.
 *
 * Verifies the production build (run `npm run build` first) against the
 * offline-first requirements: the service worker precaches every file the app
 * can request, the whole module graph reachable from index.html resolves from
 * that cache, and nothing depends on external hosts or CDNs.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIST = join(__dirname, '..', 'dist');
/** Same as vite.config.ts: the public path the build was made for. */
const BASE = process.env.BASE_PATH || '/';
const hasBuild = existsSync(join(DIST, 'sw.js'));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [relative(DIST, p).split('\\').join('/')];
  });
}

function precacheUrls(): Set<string> {
  const sw = readFileSync(join(DIST, 'sw.js'), 'utf8');
  return new Set([...sw.matchAll(/"url":"([^"]+)"/g)].map((m) => m[1]));
}

/** Every same-origin asset a file references (scripts, styles, dynamic imports, workers, icons). */
function references(file: string, text: string): string[] {
  const dir = posix.dirname(file);
  const refs = new Set<string>();
  const add = (u: string) => {
    if (/^(https?:|data:|blob:|#|mailto:)/.test(u)) return;
    const clean = u.split(/[?#]/)[0];
    if (!clean) return;
    if (clean.startsWith('/') && !clean.startsWith(BASE)) throw new Error(`${file} references ${clean} outside the base path ${BASE}`);
    refs.add(clean.startsWith('/') ? clean.slice(BASE.length) : posix.normalize(posix.join(dir, clean)));
  };
  if (file.endsWith('.html')) {
    for (const m of text.matchAll(/(?:src|href)="([^"]+)"/g)) add(m[1]);
  } else if (file.endsWith('.js')) {
    for (const m of text.matchAll(/(?:import\(|from|import)\s*["'`](\.{1,2}\/[^"'`]+\.js)["'`]/g)) add(m[1]);
    for (const m of text.matchAll(/new URL\(\s*["'`]([^"'`]+)["'`]\s*,\s*import\.meta\.url/g)) add(m[1]);
    for (const m of text.matchAll(/["'`]((?:\/[\w.-]+)*\/assets\/[^"'`]+\.(?:js|css))["'`]/g)) add(m[1]);
  } else if (file.endsWith('.webmanifest')) {
    const json = JSON.parse(text) as { icons: { src: string }[] };
    json.icons.forEach((i) => add(i.src));
  } else if (file.endsWith('.css')) {
    for (const m of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) add(m[1]);
  }
  return [...refs];
}

describe.skipIf(!hasBuild)('offline application loading (production build)', () => {
  it('precaches every file of the build (except the service worker itself)', () => {
    const urls = precacheUrls();
    const files = walk(DIST).filter((f) => !/^sw\.(m?js)$/.test(f) && !f.endsWith('.map'));
    const missing = files.filter((f) => !urls.has(f));
    expect(missing).toEqual([]);
    for (const required of ['index.html', 'offline.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png']) {
      expect(urls.has(required), required).toBe(true);
    }
    expect([...urls].some((u) => /image\.worker-.*\.js$/.test(u))).toBe(true);
    expect([...urls].some((u) => u.endsWith('.css'))).toBe(true);
  });

  it('the full module graph reachable from index.html is served from the cache', () => {
    const cached = precacheUrls();
    const seen = new Set<string>();
    const queue = ['index.html', 'manifest.webmanifest'];
    while (queue.length) {
      const f = queue.shift()!;
      if (seen.has(f)) continue;
      seen.add(f);
      expect(cached.has(f), `${f} must be precached`).toBe(true);
      const text = readFileSync(join(DIST, f), 'utf8');
      for (const r of references(f, text)) if (!seen.has(r)) queue.push(r);
    }
    // Lazy feature screens, the image worker and the stylesheet must all be reachable.
    const reached = [...seen];
    expect(reached.some((f) => /WatermarkStudio-.*\.js$/.test(f))).toBe(true);
    expect(reached.some((f) => /PhotoEditor-.*\.js$/.test(f))).toBe(true);
    expect(reached.some((f) => /image\.worker-.*\.js$/.test(f))).toBe(true);
    expect(reached.some((f) => f.endsWith('.css'))).toBe(true);
  });

  it('serves the app shell for navigations and has an offline fallback page', () => {
    const sw = readFileSync(join(DIST, 'sw.js'), 'utf8');
    expect(sw).toContain('index.html');
    expect(sw).toContain('offline.html');
    expect(sw).toContain('SKIP_WAITING'); // updates wait for the user
    const offline = readFileSync(join(DIST, 'offline.html'), 'utf8');
    expect(offline).not.toMatch(/(?:src|href)="https?:/);
  });

  it('loads nothing from external hosts or CDNs', () => {
    const html = readFileSync(join(DIST, 'index.html'), 'utf8');
    expect(html).not.toMatch(/(?:src|href)="(?:https?:)?\/\//);
    const forbidden = /fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|unpkg\.com|cdnjs|googletagmanager|google-analytics|sentry\.io|segment\.io/;
    for (const f of walk(DIST).filter((x) => /\.(js|css|html|webmanifest)$/.test(x))) {
      const text = readFileSync(join(DIST, f), 'utf8');
      expect(forbidden.test(text), f).toBe(false);
      if (f.endsWith('.css')) expect(text).not.toMatch(/url\(\s*["']?https?:/);
      // No network calls to absolute URLs anywhere in app code.
      expect(text).not.toMatch(/fetch\(\s*["'`]https?:/);
    }
  });

  it('ships a valid installable web app manifest', () => {
    const m = JSON.parse(readFileSync(join(DIST, 'manifest.webmanifest'), 'utf8'));
    expect(m.name).toBe('PixMark Studio');
    expect(m.short_name).toBeTruthy();
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBeTruthy();
    const sizes = m.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(m.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
    for (const i of m.icons as { src: string }[]) expect(existsSync(join(DIST, i.src.replace(/^\//, '')))).toBe(true);
  });
});

describe.runIf(!hasBuild)('offline build checks', () => {
  it.skip('run `npm run build` first to verify the offline cache', () => {});
});
