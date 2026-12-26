/*
 * Runs inside the service worker, before Workbox (vite.config.ts: workbox.importScripts).
 *
 * Versions up to 26 December 2026 kept every voice clip in the update cache. On a tablet with no space left the next
 * update could not be stored beside them, so it failed every time and the old version stayed for good. This drops
 * those old clips (nothing else, and never anything he made: saved worlds are not kept in these caches) before the new
 * files are stored. The clips come back one by one in the separate voice cache.
 */
(() => {
  const makeRoom = async () => {
    try {
      for (const name of await caches.keys()) {
        if (!name.startsWith('workbox-precache')) continue;
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          if (/\/voice\/[^/]+\/[^/]+\.ogg$/.test(new URL(request.url).pathname)) await cache.delete(request);
        }
      }
    } catch { /* The update is still worth trying. */ }
  };
  const add = self.addEventListener.bind(self);
  self.addEventListener = (type, listener, options) => {
    if (type !== 'install') { add(type, listener, options); return; }
    // The listener's own waitUntil is allowed here because this one is still pending.
    add(type, event => event.waitUntil(makeRoom().then(() => { listener(event); })), options);
  };
})();
