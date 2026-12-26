/** The service worker's cache for voice clips (vite.config.ts names it too; a test keeps them the same). */
export const VOICE_CACHE = 'block-pals-voice';

interface Deps {
  caches: Pick<CacheStorage, 'open'>;
  fetch: (url: string) => Promise<Response>;
  /** The page's base, e.g. '/block-pals/'. */
  base: string;
  /** May a clip be fetched now (online, on screen)? */
  ready: () => boolean;
  wait: (ms: number) => Promise<void>;
  signal?: AbortSignal;
}

/** Between clips, so the game stays smooth and the network is shared. */
const GAP_MS = 400;
const PAUSED_MS = 10_000;
/** The tablet is probably full: stop until the next start rather than try hundreds of times. */
const MAX_MISSES = 3;

/**
 * Keeps every voice clip on the tablet for playing offline, one at a time and never in the way. Clips no longer
 * used are dropped first, so they make room. Returns how many were added. Never throws.
 */
export async function fillVoiceStore(d: Deps): Promise<number> {
  let added = 0;
  try {
    const manifest = await (await d.fetch(`${d.base}voice/manifest.json`)).json() as Record<string, { file: string }>;
    const wanted = new Set(Object.values(manifest).map(e => `${d.base}voice/${e.file}`));
    if (wanted.size === 0) return 0;
    const cache = await d.caches.open(VOICE_CACHE);
    const have = new Set<string>();
    for (const request of await cache.keys()) {
      const { pathname } = new URL(request.url);
      if (wanted.has(pathname)) have.add(pathname);
      else await cache.delete(request);
    }
    let misses = 0;
    for (const url of wanted) {
      if (have.has(url)) continue;
      while (!d.signal?.aborted && !d.ready()) await d.wait(PAUSED_MS);
      if (d.signal?.aborted) break;
      let kept = false;
      try {
        // The service worker keeps the clip as it passes through.
        await (await d.fetch(url)).arrayBuffer();
        await d.wait(GAP_MS);
        kept = !!await cache.match(url);
      } catch { /* a dropped network or a full tablet */ }
      if (kept) { added++; misses = 0; } else if (++misses >= MAX_MISSES) break;
    }
  } catch { /* Offline or no cache: the tablet's own voice still speaks. */ }
  return added;
}
