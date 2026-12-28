import { World } from '../core/world';
import { WORLD } from '../core/bounds';
import type { GeneratedWorld } from '../core/worldgen';

/**
 * A copy of the untouched home world as the generator made it, kept on this device so the next start does not make it
 * again (the generator always gives the same world for the same seed and build). It never holds anything he did: his
 * edits stay in his save and replay on top, exactly as on a freshly generated world.
 *
 * One copy, stamped with the build and the seed: any other stamp is ignored and replaced, so a changed generator can
 * never meet an old world. Whatever goes wrong here (no storage, damage, a slow disk) the world is simply generated.
 */
const DB = 'blockpals-world', STORE = 'world', KEY = 'home';
/** Longer than this to read the copy, and the world is generated instead. */
export const READ_LIMIT_MS = 1500;

type Layout = Omit<GeneratedWorld, 'world'>;
interface Entry { stamp: string; gz: Uint8Array<ArrayBuffer>; layout: Layout }

/** Where the copy lives (IndexedDB; a test passes its own). */
export interface WorldStore {
  read(): Promise<unknown>;
  write(entry: Entry): Promise<void>;
}

function withStore<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => { open.result.createObjectStore(STORE); };
    open.onerror = () => reject(open.error ?? new Error('no database'));
    open.onblocked = () => reject(new Error('the database is blocked'));
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(STORE, mode);
        const request = act(tx.objectStore(STORE));
        tx.oncomplete = () => { db.close(); resolve(request.result); };
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error ?? new Error('the database failed')); };
      } catch (e) { db.close(); reject(e as Error); }
    };
  });
}

export const deviceStore: WorldStore = {
  read: () => withStore('readonly', s => s.get(KEY)),
  write: async entry => { await withStore('readwrite', s => s.put(entry, KEY)); },
};

const through = async (bytes: Uint8Array<ArrayBuffer>, step: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(step as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());

/** The kept world for this stamp, or null. gzip carries its own checksum, so damaged cells are refused, not loaded. */
async function readWorld(store: WorldStore, stamp: string): Promise<GeneratedWorld | null> {
  const entry = await store.read() as Partial<Entry> | undefined;
  if (!entry || entry.stamp !== stamp || !entry.gz || !entry.layout?.spawn || !entry.layout.village || !entry.layout.caves) return null;
  const cells = await through(entry.gz, new DecompressionStream('gzip'));
  if (cells.length !== WORLD.x * WORLD.y * WORLD.z) return null;
  return { world: World.fromBuffer(WORLD.x, WORLD.y, WORLD.z, cells), ...entry.layout };
}

const soon = (task: () => void): void => { setTimeout(task, 5000); };

/** The home world for `seed`: the kept copy when there is a good one, else `generate`, whose world is then kept for next time. */
export async function cachedWorld(seed: number, generate: () => Promise<GeneratedWorld>, o: {
  build: string; store?: WorldStore; later?: (task: () => void) => void; limitMs?: number; onHit?: () => void;
}): Promise<GeneratedWorld> {
  const store = o.store ?? deviceStore;
  const stamp = `${o.build}|${seed}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const slow = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), o.limitMs ?? READ_LIMIT_MS); });
    const kept = await Promise.race([readWorld(store, stamp), slow]);
    if (kept) { o.onHit?.(); return kept; }
  } catch { /* No copy that can be used: make the world. */ } finally { clearTimeout(timer); }

  const made = await generate();
  try {
    // Copied now, before his edits go on top; packed and written later, once he is playing.
    const { world, ...rest } = made;
    const cells = world.buffer.slice() as Uint8Array<ArrayBuffer>;
    const layout = structuredClone(rest);
    (o.later ?? soon)(() => {
      void through(cells, new CompressionStream('gzip')).then(gz => store.write({ stamp, gz, layout })).catch(() => { /* Next time, perhaps. */ });
    });
  } catch { /* It is only a copy. */ }
  return made;
}
