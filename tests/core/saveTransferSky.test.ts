// @vitest-environment jsdom
import { webcrypto } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { Inventory } from '../../src/core/inventory';
import { STAR_BLOCKS } from '../../src/core/mythical';
import { LEGACY_SAVE_KEY, SAVE_KEY, V2_SAVE_KEY, storeSave, type SaveData } from '../../src/core/save';
import { MAX_BUNDLE_BYTES, buildBundle, canonicalKeys, commitImport, parseBundle, preimportKeys, type Sha256 } from '../../src/core/saveTransfer';
import { LAND_KEY, SKY_KEY, readLand, storeSky, type SkySave } from '../../src/core/skySave';

const sha256: Sha256 = async text => {
  const d = await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
};

class Mem implements Storage {
  data = new Map<string, string>();
  ops = 0;
  failOp = -1;
  writes: string[] = [];
  get length(): number { return this.data.size; }
  clear(): void { this.data.clear(); }
  key(i: number): string | null { return [...this.data.keys()][i] ?? null; }
  private tick(): void { if (this.ops++ === this.failOp) throw new Error('boom'); }
  getItem(k: string): string | null { this.tick(); return this.data.get(k) ?? null; }
  setItem(k: string, v: string): void { this.tick(); this.writes.push(k); this.data.set(k, v); }
  removeItem(k: string): void { this.tick(); this.writes.push(k); this.data.delete(k); }
}

const home = (seed: number): SaveData => ({
  version: 3, gen: 4, origin: [48, 48, 48], seed, edits: [[60, 60, 60, BlockId.Stone]], inventory: { [BlockId.Stone]: 3 },
  player: { x: 50.5, y: 60, z: 50.5 }, savedAt: 1_700_000_000_000, flags: { ledToVillage: true },
  wizard: { gift: true, met: true, led: true, solved: 1, clean: 1, bought: 0, starBlocks: Object.fromEntries(STAR_BLOCKS.map(id => [id, 1])) },
});
const sky = (seed: number): SkySave => ({ version: 1, gen: 1, seed, edits: [[5, 30, 5, BlockId.Stone]], player: { x: 5.5, y: 31, z: 5.5 }, savedAt: 9 });

/** A device with a home game and a sky game. */
function device(seed: number, withSky = true): Mem {
  const s = new Mem();
  expect(storeSave(s, home(seed))).toBe(true);
  if (withSky) expect(storeSky(s, sky(seed), home(seed), new Inventory())).toBe(true);
  s.writes = [];
  return s;
}

const bundleOf = async (keys: Record<string, string>, over: Record<string, unknown> = {}): Promise<string> =>
  JSON.stringify({ format: 'blockpals-save-bundle', formatVersion: 1, createdAt: '2026-12-01T00:00:00.000Z', keys, checksum: await sha256(canonicalKeys(keys)), ...over });

const parse = async (text: string, storage: Mem | null) => parseBundle(text, { storage, now: () => 0, sha256 });

describe('save copy includes the sky save', () => {
  test('a new copy holds both, byte for byte, and round-trips into another device', async () => {
    const a = device(11);
    const made = await buildBundle({ storage: a, now: () => 0, sha256, flush: () => true });
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(Object.keys(made.bundle.keys).sort()).toEqual([SAVE_KEY, SKY_KEY].sort());
    expect(made.bundle.keys[SKY_KEY]).toBe(a.getItem(SKY_KEY));
    const b = device(22);
    b.data.set(LAND_KEY, 'sky');
    const r = await parse(made.text, b);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.sky).toBe(a.getItem(SKY_KEY));
    expect(commitImport(r.raw, { storage: b, sky: r.sky, stopAutosave: () => {} }).ok).toBe(true);
    expect(b.getItem(SAVE_KEY)).toBe(a.getItem(SAVE_KEY));
    expect(b.getItem(SKY_KEY)).toBe(a.getItem(SKY_KEY));
    // the sky he had before is kept in a pre-import slot, and he lands at home
    expect(b.getItem(preimportKeys(SKY_KEY)[0])).not.toBeNull();
    expect(readLand(b, home(1).wizard as never)).toBe('home');
    expect(b.getItem(LAND_KEY)).toBe('home');
  });

  test('a device with no sky save makes a copy with no sky key', async () => {
    const a = device(11, false);
    const made = await buildBundle({ storage: a, now: () => 0, sha256, flush: () => true });
    expect(made.ok && Object.keys(made.bundle.keys)).toEqual([SAVE_KEY]);
  });

  test('an unreadable sky key means no copy, a damaged or newer one is left out and flagged', async () => {
    const a = device(11);
    a.data.set(SKY_KEY, 'garbage');
    const made = await buildBundle({ storage: a, now: () => 0, sha256, flush: () => true });
    expect(made.ok && Object.keys(made.bundle.keys)).toEqual([SAVE_KEY]);
    expect(made.ok && made.skyLeftOut).toBe(true);
    const fine = await buildBundle({ storage: device(11), now: () => 0, sha256, flush: () => true });
    expect(fine.ok && fine.skyLeftOut).toBeFalsy();
    const none = await buildBundle({ storage: device(11, false), now: () => 0, sha256, flush: () => true });
    expect(none.ok && none.skyLeftOut).toBeFalsy();
    const b = device(12);
    const get = b.getItem.bind(b);
    b.getItem = (k: string) => { if (k === SKY_KEY) throw new Error('blocked'); return get(k); };
    const refused = await buildBundle({ storage: b, now: () => 0, sha256, flush: () => true });
    expect(refused.ok).toBe(false);
  });
});

describe('a copy never pairs the live bag with an older stored sky', () => {
  test('flush failed in the sky: live bag + live sky together', async () => {
    const a = device(71);
    const live = JSON.stringify({ ...sky(71), savedAt: 12345, edits: [[7, 30, 7, BlockId.Stone]] });
    const liveHome = JSON.stringify({ ...home(71), inventory: { [BlockId.Stone]: 50 } });
    const made = await buildBundle({ storage: a, now: () => 0, sha256, flush: () => false, snapshot: () => liveHome, skySnapshot: () => live });
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.bundle.keys[SKY_KEY]).toBe(live);
    expect(made.bundle.keys[SAVE_KEY]).toBe(liveHome);
  });
  test('a live sky that cannot be read means no copy (stale), never a mixed pair', async () => {
    const a = device(72);
    const liveHome = JSON.stringify(home(72));
    const bad = await buildBundle({ storage: a, now: () => 0, sha256, flush: () => false, snapshot: () => liveHome, skySnapshot: () => 'junk' });
    expect(bad.ok === false && bad.reason).toBe('stale');
    const boom = await buildBundle({ storage: a, now: () => 0, sha256, flush: () => false, snapshot: () => liveHome, skySnapshot: () => { throw new Error('x'); } });
    expect(boom.ok === false && boom.reason).toBe('stale');
  });
  test('at home (skySnapshot gives null) the stored sky is used; flushed copies use the stored pair', async () => {
    const a = device(73);
    const liveHome = JSON.stringify(home(73));
    const made = await buildBundle({ storage: a, now: () => 0, sha256, flush: () => false, snapshot: () => liveHome, skySnapshot: () => null });
    expect(made.ok && made.bundle.keys[SKY_KEY]).toBe(a.getItem(SKY_KEY));
    const flushed = await buildBundle({ storage: a, now: () => 0, sha256, flush: () => true, skySnapshot: () => 'ignored' });
    expect(flushed.ok && flushed.bundle.keys[SKY_KEY]).toBe(a.getItem(SKY_KEY));
  });
});

describe('restore', () => {
  test('an old copy (home only) still imports and leaves an existing sky save alone, but he lands at home', async () => {
    const old = device(31, false);
    const made = await buildBundle({ storage: old, now: () => 0, sha256, flush: () => true });
    if (!made.ok) throw new Error('no bundle');
    const b = device(32);
    b.data.set(LAND_KEY, 'sky');
    const skyBefore = b.getItem(SKY_KEY);
    const r = await parse(made.text, b);
    expect(r.ok && r.sky).toBeUndefined();
    if (!r.ok) return;
    expect(commitImport(r.raw, { storage: b, stopAutosave: () => {} }).ok).toBe(true);
    expect(b.getItem(SKY_KEY)).toBe(skyBefore);
    expect(b.getItem(LAND_KEY)).toBe('home');
    expect(b.getItem(SAVE_KEY)).toBe(old.getItem(SAVE_KEY));
  });

  test('a copy made by the v2 build (the v2 key only) still imports', async () => {
    const v2 = JSON.stringify({ version: 2, gen: 4, seed: 5, edits: [], inventory: {}, player: { x: 1, y: 6, z: 1 }, flags: { ledToVillage: false } });
    const r = await parse(await bundleOf({ [V2_SAVE_KEY]: v2 }), device(1));
    expect(r.ok).toBe(true);
  });

  test('a copy with a damaged sky is refused whole, nothing changed', async () => {
    const a = device(41);
    const r = await parse(await bundleOf({ [SAVE_KEY]: a.getItem(SAVE_KEY) as string, [SKY_KEY]: '{"version":1}' }), a);
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.reason).toBe('invalid');
    const newer = await parse(await bundleOf({ [SAVE_KEY]: a.getItem(SAVE_KEY) as string, [SKY_KEY]: JSON.stringify({ version: 2 }) }), a);
    expect(newer.ok).toBe(false);
  });

  test('all or nothing: any single failing storage operation leaves every key as it was', async () => {
    const src = device(51);
    const made = await buildBundle({ storage: src, now: () => 0, sha256, flush: () => true });
    if (!made.ok) throw new Error('no bundle');
    const mk = (): Mem => { const d = device(52); d.data.set(LAND_KEY, 'sky'); d.ops = 0; return d; };
    const probe = await parse(made.text, mk());
    if (!probe.ok) throw new Error('parse');
    const clean = mk();
    expect(commitImport(probe.raw, { storage: clean, sky: probe.sky, stopAutosave: () => {} }).ok).toBe(true);
    const total = clean.ops;
    expect(total).toBeGreaterThan(8);
    for (let n = 0; n < total; n++) {
      const s = mk();
      const before = new Map(s.data);
      s.failOp = n;
      commitImport(probe.raw, { storage: s, sky: probe.sky, stopAutosave: () => {} });
      s.failOp = -1;
      // either the whole import happened, or the storage is exactly as it was
      const imported = s.data.get(SAVE_KEY) === probe.raw;
      if (imported) {
        expect(s.data.get(SKY_KEY)).toBe(probe.sky);
        expect(s.data.get(LAND_KEY)).toBe('home');
      } else {
        expect([...s.data.entries()].sort()).toEqual([...before.entries()].sort());
      }
    }
  });

  test('a load keeps the trip count, so a tab asleep since before it is still noticed', async () => {
    const made = await buildBundle({ storage: device(51), now: () => 0, sha256, flush: () => true });
    if (!made.ok) throw new Error('no bundle');
    const dest = device(52);
    dest.data.set(LAND_KEY, 'sky:3');
    const r = await parse(made.text, dest);
    if (!r.ok) throw new Error('parse');
    expect(commitImport(r.raw, { storage: dest, sky: r.sky, stopAutosave: () => {} }).ok).toBe(true);
    expect(dest.data.get(LAND_KEY)).toBe('home:3');
  });

  test('never writes the v1 or v2 keys', async () => {
    const src = device(61);
    const made = await buildBundle({ storage: src, now: () => 0, sha256, flush: () => true });
    if (!made.ok) throw new Error('no bundle');
    const dest = device(62);
    const r = await parse(made.text, dest);
    if (!r.ok) throw new Error('parse');
    commitImport(r.raw, { storage: dest, sky: r.sky, stopAutosave: () => {} });
    expect(dest.writes).not.toContain(V2_SAVE_KEY);
    expect(dest.writes).not.toContain(LEGACY_SAVE_KEY);
  });

  test('size limit still applies', async () => {
    const r = await parse('x'.repeat(MAX_BUNDLE_BYTES + 1), null);
    expect(r.ok).toBe(false);
  });
});
