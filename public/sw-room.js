/*
 * Runs inside the service worker, before Workbox (vite.config.ts: workbox.importScripts).
 *
 * Versions up to 26 December 2026 kept every voice clip in the update cache. Each update then went through all 600 one by
 * one, starting again whenever the game was closed, and on a tablet with no space left it could not be stored at all. This drops
 * those old clips (nothing else, and never anything he made: saved worlds are not kept in these caches) before the new
 * files are stored. The clips come back one by one in the separate voice cache.
 */
(() => {
  const makeRoom = async () => {
    try {
      for (const name of await caches.keys()) {
        if (!name.startsWith('workbox-precache')) continue;
        const cache = await caches.open(name);
        const clips = (await cache.keys()).filter(r => /\/voice\/[^/]+\/[^/]+\.ogg$/.test(new URL(r.url).pathname));
        for (let i = 0; i < clips.length; i += 40) await Promise.all(clips.slice(i, i + 40).map(r => cache.delete(r)));
      }
    } catch { /* The update is still worth trying. */ }
  };
  const add = self.addEventListener.bind(self);
  self.addEventListener = (type, listener, options) => {
    if (type !== 'install') { add(type, listener, options); return; }
    // The listener's own waitUntil is allowed here because this one is still pending.
    // It never holds the update up for long: a slow tablet carries on after three seconds and the rest go meanwhile.
    const soon = () => Promise.race([makeRoom(), new Promise(resolve => { setTimeout(resolve, 3000); })]);
    add(type, event => event.waitUntil(soon().then(() => { listener(event); })), options);
  };
})();
