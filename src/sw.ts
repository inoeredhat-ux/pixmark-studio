/// <reference lib="webworker" />
/**
 * PixMark Studio service worker.
 *
 * - Precaches every build asset (HTML, JS chunks incl. the image worker, CSS,
 *   icons, manifest, offline page) so the whole app runs without a network.
 * - Serves the app shell for every navigation (SPA) from the cache.
 * - Falls back to offline.html if a navigation cannot be served at all.
 * - Never activates a new version on its own: the page asks the user and then
 *   posts SKIP_WAITING, so an active editing session is never interrupted.
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute, setCatchHandler } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

setCatchHandler(async ({ request }) => {
  if (request.destination === 'document' || request.mode === 'navigate') {
    return (await matchPrecache('offline.html')) ?? Response.error();
  }
  return Response.error();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') void self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
