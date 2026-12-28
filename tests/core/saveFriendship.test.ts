// @vitest-environment jsdom
import { webcrypto } from 'node:crypto';
import { beforeEach, describe, expect, test } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import type { Friendship } from '../../src/core/friendSave';
import { Inventory } from '../../src/core/inventory';
import { ItemId } from '../../src/core/items';
import { LEGACY_SAVE_KEY, SAVE_KEY, V2_SAVE_KEY, applySave, parseSave, readSave, storeSave, type SaveData } from '../../src/core/save';
import { buildBundle, commitImport, parseBundle, type Sha256 } from '../../src/core/saveTransfer';
import { readSky, storeSky, type SkySave } from '../../src/core/skySave';

const sha256: Sha256 = async text => Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
  b => b.toString(16).padStart(2, '0')).join('');

const home = (friendship?: unknown): SaveData => ({
  version: 3, gen: 4, origin: [48, 48, 48], seed: 7, edits: [], inventory: { [BlockId.Lamp]: 4 }, items: { [ItemId.Cake]: 1 }, itemOrder: [ItemId.Cake],
  player: { x: 50.5, y: 60, z: 50.5 }, savedAt: 1_700_000_000_000, flags: { ledToVillage: true },
  ...(friendship === undefined ? {} : { friendship: friendship as Friendship }),
});
const sky: SkySave = { version: 1, gen: 1, seed: 7, edits: [], player: { x: 5.5, y: 31, z: 5.5 }, savedAt: 9 };
const full: Friendship = {
  hearts: { bramble: 5, willow: 2 }, gifts: { bramble: true }, shared: { willow: '2026-12-28' },
  traded: { pebble: true }, turn: { bramble: 2, willow: 1 }, job: { who: 'willow', at: 1, have: 0 },
};
const stored = () => JSON.parse(localStorage.getItem(SAVE_KEY)!) as SaveData;
const count = (d: SaveData, id: number) => Inventory.fromJSON(d.inventory, d.order, d.items, d.itemOrder).count(id);

beforeEach(() => localStorage.clear());

describe('friendship in the save', () => {
  test('a save without it loads unchanged and gains nothing', () => {
    const old = home();
    expect(parseSave(JSON.stringify(old))).toEqual(old);
    expect(storeSave(localStorage, old)).toBe(true);
    expect(stored()).toEqual(old);
    expect(applySave(readSave(localStorage)!).friendship).toEqual({ hearts: {}, gifts: {}, shared: {}, traded: {}, turn: {} });
  });

  test('round-trips through the home save, the sky save and a save-a-copy', async () => {
    expect(storeSave(localStorage, home(full))).toBe(true);
    expect(readSave(localStorage)!.friendship).toEqual(full);
    expect(applySave(readSave(localStorage)!).friendship).toEqual(full);
    expect(storeSky(localStorage, sky, home(), applySave(readSave(localStorage)!).inventory)).toBe(true);
    expect(readSky(localStorage).status).toBe('ok');
    expect(stored().friendship).toEqual(full);
    const made = await buildBundle({ storage: localStorage, now: () => 0, sha256, flush: () => true });
    if (!made.ok) throw new Error('no bundle');
    localStorage.clear();
    const read = await parseBundle(made.text, { storage: localStorage, now: () => 0, sha256 });
    if (!read.ok) throw new Error('not read');
    expect(commitImport(read.raw, { storage: localStorage, sky: read.sky, stopAutosave: () => {} }).ok).toBe(true);
    expect(parseSave(localStorage.getItem(SAVE_KEY))!.friendship).toEqual(full);
    expect(localStorage.getItem(LEGACY_SAVE_KEY)).toBeNull();
    expect(localStorage.getItem(V2_SAVE_KEY)).toBeNull();
  });

  test('damaged values are dropped one by one, never the save', () => {
    const bad = {
      hearts: { bramble: 9, pebble: -2, fern: 'x', willow: 2.5, nobody: 3 }, gifts: { bramble: 1, fern: true },
      shared: { bramble: 'yesterday', pebble: '2026-01-02' }, traded: { willow: true, pebble: true },
      turn: { fern: 1e9, willow: -1 }, job: { who: 'nobody', at: 0, have: 1 },
    };
    const back = parseSave(JSON.stringify(home(bad)))!;
    expect(back.friendship).toEqual({ hearts: { bramble: 5 }, gifts: { fern: true }, shared: { pebble: '2026-01-02' }, traded: { pebble: true }, turn: { fern: 100_000 } });
    expect(back.items).toEqual({ [ItemId.Cake]: 1 });
    for (const junk of [7, 'no', [], null, {}]) {
      const s = parseSave(JSON.stringify(home(junk)))!;
      expect(s).not.toBeNull();
      expect(s.friendship).toBeUndefined();
    }
  });

  test('a stale tab never lowers hearts, forgets a job or brings back a finished one', () => {
    expect(storeSave(localStorage, home(full))).toBe(true);
    expect(storeSave(localStorage, home())).toBe(true); // a tab that knows nothing of it
    expect(stored().friendship).toEqual(full);
    const done: Friendship = { hearts: { willow: 3 }, turn: { bramble: 2, willow: 2 } };
    expect(storeSave(localStorage, home(done))).toBe(true);
    expect(stored().friendship!.job).toBeUndefined();
    expect(storeSave(localStorage, home(full))).toBe(true); // the job finished elsewhere stays finished
    const s = stored().friendship!;
    expect(s.hearts).toEqual({ bramble: 5, willow: 3 });
    expect(s.turn).toEqual({ bramble: 2, willow: 2 });
    expect(s.job).toBeUndefined();
  });

  test('a stale tab never un-gives a present: it stays in the bag, once', () => {
    const before = home({ hearts: { pebble: 5, bramble: 5 } });
    const after = home({ hearts: { pebble: 5, bramble: 5 }, gifts: { pebble: true, bramble: true } });
    after.inventory = { [BlockId.Lamp]: 12 };
    after.items = { [ItemId.Cake]: 3 };
    expect(storeSave(localStorage, after)).toBe(true);
    for (let i = 0; i < 2; i++) expect(storeSave(localStorage, before)).toBe(true);
    expect(stored().friendship!.gifts).toEqual({ pebble: true, bramble: true });
    expect(count(stored(), BlockId.Lamp)).toBe(12);
    expect(count(stored(), ItemId.Cake)).toBe(3);
    // the tab that has the present already is left alone
    expect(storeSave(localStorage, after)).toBe(true);
    expect(count(stored(), ItemId.Cake)).toBe(3);
  });
});
