# PixMark Studio

**Professional Photo Editing. Anywhere. Offline.**

**Live app:** https://inoeredhat-ux.github.io/pixmark-studio/

The source code is on `main` in [inoeredhat-ux/pixmark-studio](https://github.com/inoeredhat-ux/pixmark-studio). The built site is on `gh-pages`, published by `npm run deploy:gh`.

PixMark Studio is an offline-first Progressive Web App for watermarking, batch processing, resizing, compressing, converting and editing photos. All processing happens locally in the browser (Canvas, OffscreenCanvas and Web Workers). It has no backend, no login, no uploads, no analytics and loads nothing from external CDNs.

| Feature | What it does |
| --- | --- |
| Watermark Studio | Text and logo layers with font, weight, italic, colour, opacity, letter spacing, line height, rotation, outline, shadow, background box (colour, opacity, padding, radius). Logos can be PNG, JPEG or WebP and keep their aspect ratio. Supports 9 anchor positions, drag positioning, margins and a real-time preview. |
| Repeating watermark | Diagonal, horizontal, vertical and grid patterns with spacing, angle, density, opacity and size, for both text and logos. |
| Batch Watermark | Drag & drop, picker, or whole folders (100+ images). Shows thumbnails and per-item status. You can select, remove, clear, cancel and retry failed items. Concurrency is controlled. Results save as individual files, a ZIP, a chosen folder or a native share. |
| Image Resizer | Pixels or percentage, with keep-aspect toggle and contain/cover/pad/stretch. Social presets: IG Square 1080², IG Portrait 1080×1350, IG Story 1080×1920, FB 1200×630, YT 1280×720. |
| Image Compressor | JPEG, PNG and WebP. Quality slider, a target file size (binary search, verified after encoding), before/after preview with real measured sizes, and an option to never make files bigger. |
| Image Converter | Converts between JPG, PNG and WebP (all six directions). Transparency is preserved where possible, and a warning appears when it will be flattened. |
| Photo Editor | Crop with aspect presets, rotate 90°, straighten, and flip H/V. Adjust brightness, contrast, saturation, sharpness and grayscale, and apply 7 filters. Undo/redo and before/after are available. Editing is non-destructive and runs on a preview proxy; the export is rendered once from the original. |
| Presets | Save, edit, rename, duplicate, delete, apply, export and import presets as JSON, with logos embedded. Six sample presets are included. |
| Export | JPG, PNG or WebP with quality settings. File names follow a pattern (`{name} {index} {date} {width} {height} {format}` plus a suffix). Output goes to a ZIP, a folder (File System Access API), a download or native share. Originals are never overwritten. |

EXIF orientation is applied to every photo, so portrait phone shots come out upright.

## Built-in brand logos

The app ships with four logos in `src/assets/brand/`. Both are bundled and cached, so they work offline and need no upload.

| Logo | Asset id | Used for |
| --- | --- | --- |
| **Inilah.com** (`inilah.png`) | `brand-inilah` | **The default watermark.** New users start with it bottom-right at 24% width, 90% opacity, with a soft shadow. |
| **Inilah Infografis** (`inilah-infografis.png`) | `brand-inilah-infografis` | One tap under *Layers → Brand logos*. Full colour, so no shadow by default. The source file is only 255 px wide; replace it with a larger version for sharp results on big photos. |
| **Inilah Review** (`inilah-review.png`) | `brand-inilah-review` | One tap under *Layers → Brand logos*. 30% width, because the logo is wide. |
| **Suara Dari Rimba** (`suara-dari-rimba.png`) | `brand-suara-dari-rimba` | One tap under *Layers → Brand logos*. |

The white logos get a **shadow** by default. Every logo layer also offers **Recolour logo** (white, black, navy, red or any colour) for bright photos.

Ready-made presets, which are also added to existing installs:

- Inilah.com — Logo
- Inilah.com — Logo + photo credit
- Inilah.com — Anti-copy (repeating)
- Suara Dari Rimba — Logo
- Suara Dari Rimba — Anti-copy (repeating)
- Inilah Infografis — Logo
- Inilah Review — Logo

To replace a logo:

1. Trim the new transparent PNG with `node scripts/trim-logo.mjs <input.png> src/assets/brand/<file>.png`.
2. Rebuild. Installed apps pick up the new file automatically.

To add another brand, add it to `src/features/brand/brand.ts` and `brandLogos.ts`.

## Requirements

- Node.js 20+ (developed on Node 24) and npm.
- A Chromium browser, Firefox or Safari. Chrome and Edge provide the full feature set, including folder saving and file handling.

## Development

```powershell
npm install
npm run dev          # http://localhost:5173 (service worker disabled in dev)
```

| Script | Purpose |
| --- | --- |
| `npm run typecheck` | TypeScript project check (app, service worker, tests, config) |
| `npm run build` | Typecheck and production build to `dist/`, including the service worker and precache manifest |
| `npm run preview` | Serves `dist/` at http://localhost:4173 so you can test the real PWA and offline mode |
| `npm test` | Runs every test (the offline suite runs only when `dist/` exists) |
| `npm run test:all` | Build, then run all tests, including the offline cache checks |
| `npm run icons` | Regenerates the PNG/SVG icons in `public/icons` |

## Tests

The tests run in Node with real pixel rendering (`@napi-rs/canvas`) and `fake-indexeddb`.

- **watermark.test.ts**: 9-point positioning, custom/rotated positions, units, hit testing, tiling patterns, text rendering, opacity, background box, multi-line text, letter spacing, logo aspect/transparency/opacity, and multiple layers.
- **pipeline.test.ts**: resize modes, compression, verified target size, PNG depth, never-bigger, all 6 conversions, transparency preserve/flatten, corrupted files, and EXIF orientation (with and without decoder support).
- **batch-export.test.ts**: queue concurrency, failures, cancel and retry, a real engine batch, file names, and ZIP integrity.
- **storage.test.ts**: IndexedDB persistence for settings, presets, logo assets, recents (with consent) and exports, plus the preset import/export round trip.
- **offline.test.ts**: confirms that every build file is precached, the whole module graph from `index.html` is served from the cache (including lazy screens and the image worker), the offline fallback works, the manifest is valid, and there are no external hosts or CDNs.

## Deployment

### GitHub Pages (current live site)

```powershell
npm run deploy:gh
```

This runs [scripts/deploy-gh-pages.ps1](scripts/deploy-gh-pages.ps1), which:

1. Builds with `BASE_PATH=/pixmark-studio/` (`npm run build:gh` does the build alone).
2. Re-runs the offline cache checks against that build.
3. Force-pushes `dist/` plus a `.nojekyll` file to the `gh-pages` branch.

GitHub Pages serves that branch within about a minute. Open copies of the app then show an **Update** banner. The script needs Git for Windows; the first push asks you to sign in to GitHub in the browser.

### Any other static host

The build in `dist/` is a fully static site, so any static host works (Netlify, Vercel, Cloudflare Pages, GitHub Pages, Nginx, IIS, S3 with CloudFront).

1. Run `npm run build`.
2. Upload the contents of `dist/` to the web root.
3. **Serve over HTTPS.** Service workers and installation require it; `localhost` is the only exception.
4. Set the cache headers:
   - `sw.js`, `index.html` and `manifest.webmanifest`: `Cache-Control: no-cache`.
   - `assets/*` (hashed file names): `Cache-Control: public, max-age=31536000, immutable`.
5. Serve `.webmanifest` as `application/manifest+json`.

The app is built for the domain root (`/`). To host it in a subfolder, set `base` in `vite.config.ts` and adjust `start_url`/`scope` in `public/manifest.webmanifest`.

Example for Nginx:

```nginx
location = /sw.js { add_header Cache-Control "no-cache"; }
location = /index.html { add_header Cache-Control "no-cache"; }
location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
location / { try_files $uri /index.html; }
```

## Installing the app

### Android (Chrome / Edge / Samsung Internet)

1. Open the site over HTTPS.
2. Tap **Install app** in the menu (⋮), or use the banner or the *Install* button in PixMark.
3. The app opens full-screen from the home screen and works without a connection.

### Windows / macOS / Linux (Chrome or Edge)

1. Open the site.
2. Click the install icon in the address bar, or **Install PixMark Studio** in the sidebar.
3. The app gets its own window, a Start menu or Dock entry and shortcuts. It is also registered as an **Open with** handler for JPG, PNG and WebP: one file opens the Studio, several open Batch.

### iOS / iPadOS (Safari)

Tap **Share**, then **Add to Home Screen**.

## Verifying offline mode

1. Run `npm run build`, then `npm run preview`, and open http://localhost:4173.
2. Wait for the toast *"Ready to work offline"*. You can also check DevTools → Application → Service Workers; the precache holds 38 entries.
3. Either stop the preview server or enable DevTools → Network → **Offline**.
4. Reload the page. Every tool, the image worker and all screens still load from the cache.

`npm run test:all` runs the same checks automatically.

## Updates

When a new version is deployed, the service worker downloads it in the background. A banner then offers **Update**. The update is never applied by itself. If work is in progress (a batch or an export), the app asks for confirmation first, so an editing session is never interrupted. While online, the app checks for updates every hour (you can turn this off in Settings) and also on demand.

## Privacy

- Photos never leave the device. There is no server-side processing, no cloud upload and no analytics.
- Original photos are **not stored** unless you turn on *Remember photos of recent projects* in Settings. Otherwise only names, sizes and settings are kept, and turning the option off deletes any stored photos.
- Temporary data is released as soon as it is no longer needed: object URLs, decoded bitmaps and worker buffers.
- Settings, presets (with their logos), recent-project metadata and export history live in IndexedDB on this device.

## Architecture

```
src/
  app/            App shell, navigation (hash routes), theme, bootstrap
  components/     Shared UI: controls, dialogs, drop zone, compare view, icons
  features/       dashboard, watermark, batch-watermark, resize, compress,
                  convert, photo-editor, presets, export, settings
  image-engine/   Pure, environment-agnostic processing
    watermark/    layout (positions, tiling, hit tests) and rendering
    resize/       planning plus high-quality stepped downscaling
    compression/  encoding, PNG colour-depth reduction, verified target size
    conversion/   format sniffing (magic bytes), MIME and extension mapping
    filters/      colour-matrix adjustments, filters, sharpen
    crop/         rotate, flip, straighten and crop in a single draw
    exif.ts       EXIF orientation
    pipeline.ts   decode → geometry → adjust → resize → watermark → encode
  workers/        Worker protocol, handlers, worker pool (priority, abort), queue
  database/       Small IndexedDB wrapper
  services/       Repositories, file loading, saving (FS Access, share, download),
                  ZIP, PWA registration, preset import/export
  stores/         Zustand stores
  hooks/, utils/, styles/, types/
  sw.ts           Service worker (Workbox precache, SPA shell, offline fallback)
public/           manifest.webmanifest, offline.html, icons/
tests/            Vitest suites (see above)
```

### Key design points

- **One engine, three environments.** The `EngineEnv` abstraction runs the same pipeline in a Web Worker (OffscreenCanvas), on the main thread (DOM canvas fallback for older Safari) and in Node tests (`@napi-rs/canvas`).
- **Resolution-independent watermarks.** Sizes, margins and tile gaps are expressed relative to the image (1 unit = 1% of the shorter side). The 1600 px preview therefore matches the full-resolution export exactly, and one design adapts to every photo in a mixed batch.
- **Preview proxies.** Editing runs on a downscaled bitmap. The original is decoded only once, at export time, in a worker.
- **Verified sizes.** The compressor never promises a target size it hasn't measured. Target mode binary-searches the quality and reports whether the limit was actually met.

## Dependencies

| Package | Why |
| --- | --- |
| react, react-dom | UI |
| zustand | Small state stores |
| fflate | Streaming ZIP creation (~8 KB) |
| workbox-* (via vite-plugin-pwa) | Precaching and routing in the service worker |
| tailwindcss | Styling (build time only) |
| vitest, @napi-rs/canvas, fake-indexeddb | Tests only |

No runtime dependency loads remote resources.

## Known limitations

- **WebP encoding** needs browser support. Safari before version 16.4 cannot encode WebP, so the app falls back to PNG or JPEG and tells you.
- **Very large images** can exceed browser canvas limits. iOS limits a canvas to about 16 megapixels; desktop browsers allow 250+ megapixels.
- **Fonts** use system font stacks, because no web fonts are downloaded. Results can therefore look slightly different across operating systems.
- **EXIF metadata** other than orientation is not copied to exported files. This is a privacy benefit: GPS data is removed.
- **Folder saving** (File System Access API) is Chromium-only. Other browsers download files or a ZIP instead.
- **Animated GIFs** are processed as their first frame.
