// @vitest-environment jsdom
import { describe, expect, test } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { SKY_WORLD } from '../../src/core/bounds';
import { Inventory } from '../../src/core/inventory';
import { ItemId } from '../../src/core/items';
import { STAR_BLOCKS } from '../../src/core/mythical';
import { ALL_SAVE_KEYS, BAD_SKY_KEY, BAD_V3_KEY, LEGACY_SAVE_KEY, SAVE_KEY, V2_SAVE_KEY, inspectSave, readSave, storeSave, type SaveData } from '../../src/core/save';
import { transferResetKeys } from '../../src/core/saveTransfer';
import { LAND_KEY, SKY_KEY, inspectSky, readLand, readLandMark, readSky, setLand, skyNeedsRetry, skyUsable, storeSky, type SkySave } from '../../src/core/skySave';

class MemStorage implements Storage {
  data: Map<string, string>;
  log: Array<[string, string]> = [];
  failGet: (k: string) => boolean = () => false;
  failSet: (k: string, nth: number) => boolean = () => false;
  private sets = 0;
  constructor(data = new Map<string, string>()) { this.data = data; }
  get length(): number { return this.data.size; }
  clear(): void { this.data.clear(); }
  key(i: number): string | null { return [...this.data.keys()][i] ?? null; }
  getItem(k: string): string | null { if (this.failGet(k)) throw new Error('blocked'); return this.data.get(k) ?? null; }
  setItem(k: string, v: string): void { this.log.push(['set', k]); if (this.failSet(k, this.sets++)) throw new Error('quota'); this.data.set(k, v); }
  removeItem(k: string): void { this.log.push(['remove', k]); this.data.delete(k); }
  /** Another tab: the same stored data, its own page session. */
  other(): MemStorage { return new MemStorage(this.data); }
}

const allStars = (n = 1): Record<number, number> => Object.fromEntries(STAR_BLOCKS.map(id => [id, n]));

function home(over: Partial<SaveData> = {}): SaveData {
  return {
    version: 3, gen: 4, origin: [48, 48, 48], seed: 7,
    edits: [[60, 60, 60, BlockId.Stone], [61, 60, 60, BlockId.Grass]],
    inventory: { [BlockId.Stone]: 5, [BlockId.HoneyStar]: 1 }, order: [BlockId.Stone, BlockId.HoneyStar],
    items: { [ItemId.Gem]: 2 }, itemOrder: [ItemId.Gem],
    player: { x: 50.5, y: 60, z: 50.5 }, savedAt: 1_700_000_000_000,
    crops: [[62, 60, 60, 1000]], trees: [[63, 60, 60, 1, 50]],
    animals: [[0, 55.5, 60, 55.5, 30, 0]],
    flags: { ledToVillage: true, hints: ['plantSome'], cavesSeen: true },
    wizard: { gift: true, met: true, led: true, solved: 9, clean: 4, bought: 2, hints: ['seeLight'], star: { solved: 12, clean: 8 }, starBlocks: allStars(1) },
    ...over,
  };
}

const skyData = (s: Storage | null): SkySave | null => { const r = readSky(s); return r.status === 'ok' ? r.sky : null; };

const sky = (over: Partial<SkySave> = {}): SkySave => ({
  version: 1, gen: 1, seed: 99, edits: [[10, 30, 10, BlockId.Stone]], player: { x: 10.5, y: 31, z: 10.5 }, savedAt: 5_000, ...over,
});

const bagOf = (blocks: Record<number, number>, items: Record<number, number> = {}): Inventory => {
  const inv = new Inventory();
  for (const [id, n] of Object.entries(blocks)) inv.add(Number(id) as BlockId, n);
  for (const [id, n] of Object.entries(items)) inv.add(Number(id) as ItemId, n);
  return inv;
};

const seeded = (h: SaveData = home()): MemStorage => {
  const s = new MemStorage();
  expect(storeSave(s, h)).toBe(true);
  readSave(s);
  return s;
};
const stored = (s: Storage): SaveData => inspectSave(s.getItem(SAVE_KEY), [3])!.data;
const bagFields = ['inventory', 'items', 'order', 'itemOrder'] as const;
const homeOnly = (d: SaveData): Record<string, unknown> => {
  const copy: Record<string, unknown> = { ...d };
  for (const k of bagFields) delete copy[k];
  return copy;
};

describe('keys', () => {
  test('names and reset coverage', () => {
    expect(SKY_KEY).toBe('blockpals.sky.v1');
    expect(LAND_KEY).toBe('blockpals.land.v1');
    expect(BAD_SKY_KEY).toBe('blockpals.sky.v1.bad');
    for (const k of [SKY_KEY, LAND_KEY, BAD_SKY_KEY, `${BAD_SKY_KEY}.2`]) expect(ALL_SAVE_KEYS).toContain(k);
    expect(transferResetKeys()).toContain(`${SKY_KEY}.preimport`);
  });
});

describe('storeSky: the home fields stay as stored, only the bag changes', () => {
  test('ten sky saves leave every home field deep-equal (savedAt, wizard, farm, friends included)', () => {
    const h = home({ friends: [[0, 1, 50, 60, 50, 10]] as unknown as SaveData['friends'], grumpStats: [3, 100, 200, 1] });
    const s = seeded(h);
    const before = stored(s);
    for (let i = 0; i < 10; i++) {
      const bag = bagOf({ [BlockId.Stone]: 5 + i, [BlockId.HoneyStar]: 1 }, { [ItemId.Gem]: 2 });
      expect(storeSky(s, sky({ savedAt: 5_000 + i }), h, bag)).toBe(true);
    }
    const after = stored(s);
    expect(homeOnly(after)).toEqual(homeOnly(before));
    expect(after.savedAt).toBe(1_700_000_000_000);
    expect(after.wizard).toEqual(before.wizard);
    expect(after.inventory[BlockId.Stone]).toBe(14);
    expect(skyData(s)?.savedAt).toBe(5_009);
  });

  test('items and both orders are replaced; an empty item bag drops them', () => {
    const s = seeded();
    const bag = bagOf({ [BlockId.Grass]: 3 });
    bag.add(BlockId.Stone, 1); bag.remove(BlockId.Stone, 1); // emptied kinds keep their place
    expect(storeSky(s, sky(), home(), bag)).toBe(true);
    const d = stored(s);
    expect(d.inventory).toEqual({ [BlockId.Grass]: 3 });
    expect(d.order).toEqual([BlockId.Grass, BlockId.Stone]);
    expect(d.items).toBeUndefined();
    expect(d.itemOrder).toBeUndefined();
  });

  test('uses the STORED home save, not a stale copy handed in', () => {
    const s = seeded();
    const newer = home({ savedAt: 1_800_000_000_000, edits: [[1, 2, 3, BlockId.Stone]] });
    expect(storeSave(s.other(), newer)).toBe(true);
    expect(storeSky(s, sky(), home(), bagOf({ [BlockId.Stone]: 1 }))).toBe(true);
    expect(stored(s).savedAt).toBe(1_800_000_000_000);
    expect(stored(s).edits).toEqual([[1, 2, 3, BlockId.Stone]]);
  });

  test('writes the sky key first, then v3, and never the v1 or v2 keys', () => {
    const s = seeded();
    s.log = [];
    expect(storeSky(s, sky(), home(), bagOf({ [BlockId.Stone]: 1 }))).toBe(true);
    const keys = s.log.map(([, k]) => k);
    expect(keys).toEqual([SKY_KEY, SAVE_KEY]);
    expect(keys).not.toContain(V2_SAVE_KEY);
    expect(keys).not.toContain(LEGACY_SAVE_KEY);
  });

  test('a sky save that is not a sky save is refused, edits are checked against the block table', () => {
    const s = seeded();
    expect(storeSky(s, { ...sky(), seed: 1.5 }, home(), bagOf({}))).toBe(false);
    expect(s.getItem(SKY_KEY)).toBeNull();
    const odd = sky({ edits: [[1, 1, 1, BlockId.Stone], [1, 1, 2, 9999], [SKY_WORLD.x, 1, 1, BlockId.Stone], [1, SKY_WORLD.y, 1, BlockId.Stone]] });
    expect(storeSky(s, odd, home(), bagOf({}))).toBe(true);
    expect(skyData(s)?.edits).toEqual([[1, 1, 1, BlockId.Stone]]);
  });

  test('a higher stored sky gen is never lowered', () => {
    const s = seeded();
    expect(storeSky(s, sky({ gen: 3 }), home(), bagOf({}))).toBe(true);
    expect(storeSky(s, sky({ gen: 1 }), home(), bagOf({}))).toBe(true);
    expect(skyData(s)?.gen).toBe(3);
  });
});

describe('storeSky: the two keys never end up apart', () => {
  test('v3 refused (a newer build stored it): the previous sky comes back, v3 untouched', () => {
    const s = seeded();
    expect(storeSky(s, sky({ savedAt: 1 }), home(), bagOf({}))).toBe(true);
    const skyBefore = s.getItem(SKY_KEY);
    const newer = JSON.stringify({ version: 4, whatever: true });
    s.data.set(SAVE_KEY, newer);
    expect(storeSky(s, sky({ savedAt: 2 }), home(), bagOf({}))).toBe(false);
    expect(s.getItem(SKY_KEY)).toBe(skyBefore);
    expect(s.getItem(SAVE_KEY)).toBe(newer);
  });

  test('v3 refused with no sky before: the sky key is removed again', () => {
    const s = seeded();
    s.data.set(SAVE_KEY, JSON.stringify({ version: 4 }));
    expect(storeSky(s, sky(), home(), bagOf({}))).toBe(false);
    expect(s.data.has(SKY_KEY)).toBe(false);
  });

  test('v3 write throwing (storage full on the SECOND write) restores the old sky value', () => {
    const s = seeded();
    expect(storeSky(s, sky({ savedAt: 1 }), home(), bagOf({}))).toBe(true);
    const skyBefore = s.getItem(SKY_KEY);
    const v3Before = s.getItem(SAVE_KEY);
    s.failSet = k => k === SAVE_KEY;
    expect(storeSky(s, sky({ savedAt: 2, edits: [] }), home(), bagOf({ [BlockId.Stone]: 9 }))).toBe(false);
    expect(s.getItem(SKY_KEY)).toBe(skyBefore);
    expect(s.getItem(SAVE_KEY)).toBe(v3Before);
  });

  test('second write failing with no sky before removes the new sky key', () => {
    const s = seeded();
    s.failSet = k => k === SAVE_KEY;
    expect(storeSky(s, sky(), home(), bagOf({}))).toBe(false);
    expect(s.data.has(SKY_KEY)).toBe(false);
  });

  test('storage full on the FIRST write: nothing is written, v3 untouched, false', () => {
    const s = seeded();
    const v3Before = s.getItem(SAVE_KEY);
    s.failSet = k => k === SKY_KEY;
    expect(storeSky(s, sky(), home(), bagOf({ [BlockId.Stone]: 9 }))).toBe(false);
    expect(s.data.has(SKY_KEY)).toBe(false);
    expect(s.getItem(SAVE_KEY)).toBe(v3Before);
  });

  test('unreadable or missing storage never throws', () => {
    const s = seeded();
    s.failGet = () => true;
    expect(storeSky(s, sky(), home(), bagOf({}))).toBe(false);
    expect(storeSky(null, sky(), home(), bagOf({}))).toBe(false);
    expect(skyData(s)).toBeNull();
    expect(skyData(null)).toBeNull();
  });
});

describe('storeSky: damaged and newer sky saves', () => {
  test('a damaged sky save is copied to .bad before it is replaced', () => {
    const s = seeded();
    s.data.set(SKY_KEY, '{ not json');
    expect(storeSky(s, sky(), home(), bagOf({}))).toBe(true);
    expect(s.getItem(BAD_SKY_KEY)).toBe('{ not json');
    expect(skyData(s)?.seed).toBe(99);
  });

  test('a sky save with some bad edits keeps its good edits and is copied to .bad', () => {
    const s = seeded();
    const raw = JSON.stringify({ ...sky(), edits: [[1, 1, 1, BlockId.Stone], [1, 1, 1, 9999], 'x'] });
    s.data.set(SKY_KEY, raw);
    expect(skyData(s)?.edits).toEqual([[1, 1, 1, BlockId.Stone]]);
    expect(storeSky(s, skyData(s)!, home(), bagOf({}))).toBe(true);
    expect(s.getItem(BAD_SKY_KEY)).toBe(raw);
    expect(skyData(s)?.edits).toEqual([[1, 1, 1, BlockId.Stone]]);
  });

  test('a damaged sky that cannot be kept first is not replaced', () => {
    const s = seeded();
    s.data.set(SKY_KEY, 'garbage');
    s.failSet = k => k.startsWith(BAD_SKY_KEY);
    expect(storeSky(s, sky(), home(), bagOf({}))).toBe(false);
    expect(s.getItem(SKY_KEY)).toBe('garbage');
  });

  test('a sky save from a newer build is never overwritten and v3 is not touched', () => {
    const s = seeded();
    const newer = JSON.stringify({ version: 2, gen: 9, seed: 1, edits: [], player: { x: 1, y: 1, z: 1 } });
    s.data.set(SKY_KEY, newer);
    const v3Before = s.getItem(SAVE_KEY);
    expect(storeSky(s, sky(), home(), bagOf({}))).toBe(false);
    expect(s.getItem(SKY_KEY)).toBe(newer);
    expect(s.getItem(SAVE_KEY)).toBe(v3Before);
    expect(s.data.has(BAD_SKY_KEY)).toBe(false);
    expect(skyData(s)).toBeNull();
  });

  test('inspectSky rejects structural damage and clamps farm records', () => {
    expect(inspectSky(null)).toBeNull();
    expect(inspectSky('[]')).toBeNull();
    expect(inspectSky(JSON.stringify({ ...sky(), gen: 0 }))).toBeNull();
    expect(inspectSky(JSON.stringify({ ...sky(), player: { x: 'a', y: 1, z: 1 } }))).toBeNull();
    const ok = inspectSky(JSON.stringify({ ...sky(), crops: [[1, 1, 1, 5], [1, 1, 1, 6], [SKY_WORLD.x, 1, 1, 0]] }));
    expect(ok?.data.crops).toEqual([[1, 1, 1, 5]]);
  });
});

describe('Star blocks placed in the sky', () => {
  const star = BlockId.HoneyStar;

  test('with no session state at all, a Star block placed in the sky is not resurrected and counts do not drop', () => {
    const s = seeded();
    const fresh = s.other(); // a page that never read the save: no remembered Star layout
    const placed = sky({ edits: [[10, 30, 10, star]] });
    expect(storeSky(fresh, placed, home(), bagOf({ [BlockId.Stone]: 5 }))).toBe(true);
    const d = stored(s);
    expect(d.inventory[star]).toBeUndefined();
    expect(d.wizard?.starBlocks).toEqual(allStars(1));
    expect(d.edits).toEqual(home().edits);
  });

  test('a normal sky tab: placing then saving again stays put', () => {
    const s = seeded();
    const placed = sky({ edits: [[10, 30, 10, star]] });
    expect(storeSky(s, placed, home(), bagOf({ [BlockId.Stone]: 5 }))).toBe(true);
    expect(storeSky(s, placed, home(), bagOf({ [BlockId.Stone]: 5 }))).toBe(true);
    expect(stored(s).inventory[star]).toBeUndefined();
  });

  test('a stale sky tab keeps a prize the home tab won meanwhile (and the counters), minus the block placed', () => {
    const s = seeded();
    const homeTab = s.other();
    readSave(homeTab);
    const won = home({ inventory: { [BlockId.Stone]: 5, [star]: 2 }, wizard: { ...home().wizard, starBlocks: { ...allStars(1), [star]: 2 } } });
    expect(storeSave(homeTab, won)).toBe(true);
    const placed = sky({ edits: [[10, 30, 10, star]] });
    expect(storeSky(s, placed, home(), bagOf({ [BlockId.Stone]: 5 }))).toBe(true);
    const d = stored(s);
    expect(d.inventory[star]).toBe(1);
    expect(d.wizard?.starBlocks?.[star]).toBe(2);
  });

  test('a stale home tab writing afterwards never lowers the Star counts or the sky', () => {
    const s = seeded();
    const staleHome = s.other();
    readSave(staleHome);
    const placed = sky({ edits: [[10, 30, 10, star]] });
    expect(storeSky(s, placed, home(), bagOf({ [BlockId.Stone]: 5 }))).toBe(true);
    const skyRaw = s.getItem(SKY_KEY);
    expect(storeSave(staleHome, home({ inventory: { [BlockId.Stone]: 6, [star]: 1 }, wizard: { ...home().wizard, starBlocks: allStars(0) } }))).toBe(true);
    for (const id of STAR_BLOCKS) expect(stored(s).wizard?.starBlocks?.[id]).toBe(1);
    expect(s.getItem(SKY_KEY)).toBe(skyRaw);
  });
});

describe('land marker', () => {
  const open = { starBlocks: allStars(1) };
  const shut = { starBlocks: { ...allStars(1), [STAR_BLOCKS[0]]: 0 } };

  test('missing, damaged or locked means home; sky only with the unlock', () => {
    const s = new MemStorage();
    expect(readLand(s, open)).toBe('home');
    expect(setLand(s, 'sky')).toBe(true);
    expect(readLand(s, open)).toBe('sky');
    expect(readLand(s, shut)).toBe('home');
    expect(readLand(s, {})).toBe('home');
    for (const bad of ['Sky', '"sky"', '', '{}', 'sky ']) { s.data.set(LAND_KEY, bad); expect(readLand(s, open)).toBe('home'); }
    expect(setLand(s, 'home')).toBe(true);
    expect(s.getItem(LAND_KEY)).toBe('home');
  });

  test('counts the trips in the same value; an old plain marker is trip 0', () => {
    const s = new MemStorage();
    expect(readLandMark(s)).toEqual({ land: 'home', trips: 0 });
    s.data.set(LAND_KEY, 'sky');
    expect(readLandMark(s)).toEqual({ land: 'sky', trips: 0 });
    expect(setLand(s, 'home', true)).toBe(true);
    expect(setLand(s, 'sky', true)).toBe(true);
    expect(s.getItem(LAND_KEY)).toBe('sky:2');
    expect(readLand(s, open)).toBe('sky');
    expect(setLand(s, 'home')).toBe(true); // put right, not a trip: the count stays
    expect(s.getItem(LAND_KEY)).toBe('home:2');
    for (const bad of ['sky:', 'sky:-1', 'sky:1.5', 'sky:x', 'sky:1:2', 'sky:9999999999999999', ':3']) {
      s.data.set(LAND_KEY, bad);
      expect(readLandMark(s), bad).toEqual({ land: 'home', trips: 0 });
    }
    s.failGet = () => true;
    expect(readLandMark(s)).toBeNull();
    expect(readLandMark(null)).toBeNull();
  });

  test('blocked storage never throws', () => {
    const s = new MemStorage();
    s.failGet = () => true;
    s.failSet = () => true;
    expect(readLand(s, open)).toBe('home');
    expect(setLand(s, 'sky')).toBe(false);
    expect(readLand(null, open)).toBe('home');
    expect(setLand(null, 'sky')).toBe(false);
  });
});


describe('review fixes: read status and the boot session', () => {
  test('readSky says why: none, ok, unreadable, newer, damaged', () => {
    const s = seeded();
    expect(readSky(s).status).toBe('none');
    expect(storeSky(s, sky(), home(), bagOf({}))).toBe(true);
    expect(readSky(s).status).toBe('ok');
    s.data.set(SKY_KEY, 'junk');
    expect(readSky(s).status).toBe('damaged');
    s.data.set(SKY_KEY, JSON.stringify({ version: 2 }));
    expect(readSky(s).status).toBe('newer');
    s.failGet = k => k === SKY_KEY;
    expect(readSky(s).status).toBe('unreadable');
    expect(readSky(null).status).toBe('unreadable');
  });

  test('a failed boot read never lets a later write replace a good sky', () => {
    const s = seeded();
    expect(storeSky(s, sky({ savedAt: 77 }), home(), bagOf({}))).toBe(true);
    const good = s.getItem(SKY_KEY);
    const tab = s.other();
    tab.failGet = k => k === SKY_KEY;
    expect(readSky(tab).status).toBe('unreadable');
    tab.failGet = () => false; // readable again, but the sky holds a save this page never loaded
    expect(storeSky(tab, sky({ edits: [], savedAt: 1 }), home(), bagOf({}))).toBe(false);
    expect(s.getItem(SKY_KEY)).toBe(good);
    expect(storeSky(tab, sky({ edits: [], savedAt: 2 }), home(), bagOf({}))).toBe(false); // stays refused
  });

  test('after a failed boot read, a later empty key is fine to write', () => {
    const s = seeded();
    const tab = s.other();
    tab.failGet = k => k === SKY_KEY;
    readSky(tab);
    expect(storeSky(tab, sky(), home(), bagOf({}))).toBe(false); // still unreadable
    tab.failGet = () => false;
    expect(storeSky(tab, sky(), home(), bagOf({}))).toBe(true);
  });
});

describe('review fixes: Star blocks that leave the sky', () => {
  const star = BlockId.HoneyStar;
  const withStar = sky({ edits: [[10, 30, 10, star]] });
  const noStar = sky({ edits: [] });
  const total = (s: Storage): number => (stored(s).inventory[star] ?? 0) + (skyData(s)?.edits.filter(e => e[3] === star).length ?? 0);

  test('(a) a Star dug out of the sky while a home tab won another: two stay two', () => {
    const h = home({ inventory: { [BlockId.Stone]: 5 } });
    const s = seeded(h);
    expect(storeSky(s, withStar, h, bagOf({ [BlockId.Stone]: 5 }))).toBe(true); // placed: bag 0, sky 1
    const homeTab = s.other();
    readSave(homeTab);
    const won = home({ inventory: { [BlockId.Stone]: 5, [star]: 1 }, wizard: { ...home().wizard, starBlocks: { ...allStars(1), [star]: 2 } } });
    expect(storeSave(homeTab, won)).toBe(true);
    // the sky tab (stale) digs its Star: live bag has 1
    expect(storeSky(s, noStar, h, bagOf({ [BlockId.Stone]: 5, [star]: 1 }))).toBe(true);
    expect(stored(s).inventory[star]).toBe(2);
    expect(stored(s).wizard?.starBlocks?.[star]).toBe(2);
  });

  test('(b) a stale sky tab without the Star saves after another sky tab placed it: not gone from both', () => {
    const h = home({ inventory: { [BlockId.Stone]: 5 } });
    const s = seeded(h);
    const tabA = s.other();
    const tabB = s.other();
    readSave(tabA); readSave(tabB);
    expect(storeSky(tabA, withStar, h, bagOf({ [BlockId.Stone]: 5 }))).toBe(true);
    expect(total(s)).toBe(1);
    expect(storeSky(tabB, noStar, h, bagOf({ [BlockId.Stone]: 5 }))).toBe(true); // B never saw the Star
    expect(total(s)).toBeGreaterThanOrEqual(1);
  });

  test('mirror: a stale tab that still has the Star in its sky after another tab dug it: never fewer than one', () => {
    const h = home({ inventory: { [BlockId.Stone]: 5 } });
    const s = seeded(h);
    const tabA = s.other();
    const tabB = s.other();
    readSky(tabA); readSave(tabA); readSave(tabB);
    expect(storeSky(tabB, withStar, h, bagOf({ [BlockId.Stone]: 5 }))).toBe(true);
    expect(storeSky(tabA, noStar, h, bagOf({ [BlockId.Stone]: 5, [star]: 1 }))).toBe(true); // A dug it
    expect(total(s)).toBe(1);
    expect(storeSky(tabB, withStar, h, bagOf({ [BlockId.Stone]: 5 }))).toBe(true); // B stale, still shows it in the sky
    expect(total(s)).toBeGreaterThanOrEqual(1);
  });

  test('plain digging out a Star in a single tab returns it to the bag', () => {
    const h = home({ inventory: { [BlockId.Stone]: 5 } });
    const s = seeded(h);
    expect(storeSky(s, withStar, h, bagOf({ [BlockId.Stone]: 5 }))).toBe(true);
    expect(storeSky(s, noStar, h, bagOf({ [BlockId.Stone]: 5, [star]: 1 }))).toBe(true);
    expect(stored(s).inventory[star]).toBe(1);
  });
});

describe('review fixes: he is never stuck in a land that cannot save', () => {
  const open = { starBlocks: allStars(1) };
  test('readLand and skyUsable say home for a newer, unreadable or unpreservable damaged sky', () => {
    const s = seeded();
    setLand(s, 'sky');
    expect(skyUsable(s)).toBe(true);
    expect(readLand(s, open)).toBe('sky');
    s.data.set(SKY_KEY, JSON.stringify({ version: 2 }));
    expect(skyUsable(s)).toBe(false);
    expect(readLand(s, open)).toBe('home');
    s.data.set(SKY_KEY, 'junk');
    s.failSet = k => k.startsWith(BAD_SKY_KEY);
    expect(skyUsable(s)).toBe(false);
    expect(readLand(s, open)).toBe('home');
    s.failSet = () => false;
    for (const k of [BAD_SKY_KEY, `${BAD_SKY_KEY}.2`, `${BAD_SKY_KEY}.3`, `${BAD_SKY_KEY}.4`]) s.data.set(k, 'other ' + k);
    expect(readLand(s, open)).toBe('home'); // all slots full
    for (const k of [BAD_SKY_KEY, `${BAD_SKY_KEY}.2`, `${BAD_SKY_KEY}.3`, `${BAD_SKY_KEY}.4`]) s.data.delete(k);
    expect(skyUsable(s)).toBe(true); // damaged but kept: usable
    expect(s.getItem(BAD_SKY_KEY)).toBe('junk');
    s.failGet = k => k === SKY_KEY;
    expect(skyUsable(s)).toBe(false);
    expect(readLand(s, open)).toBe('home');
    expect(skyUsable(null)).toBe(false);
  });
  test('a missing sky save is usable (a fresh sky)', () => {
    expect(skyUsable(seeded())).toBe(true);
  });
});

describe('review fixes: write order and rollback failure', () => {
  test('a damaged v3 is kept BEFORE the sky key is written; if it cannot be kept, nothing is written', () => {
    const s = seeded();
    s.data.set(SAVE_KEY, 'damaged');
    s.log = [];
    expect(storeSky(s, sky(), home(), bagOf({}))).toBe(true);
    const keys = s.log.map(([, k]) => k);
    expect(keys.indexOf('blockpals.save.v3.bad')).toBeGreaterThanOrEqual(0);
    expect(keys.indexOf('blockpals.save.v3.bad')).toBeLessThan(keys.indexOf(SKY_KEY));

    const t = seeded();
    t.data.set(SAVE_KEY, 'damaged');
    t.failSet = k => k.startsWith('blockpals.save.v3.bad');
    expect(storeSky(t, sky(), home(), bagOf({}))).toBe(false);
    expect(t.data.has(SKY_KEY)).toBe(false);
  });

  test('a newer v3 stops the sky write before it starts', () => {
    const s = seeded();
    s.data.set(SAVE_KEY, JSON.stringify({ version: 4 }));
    s.log = [];
    expect(storeSky(s, sky(), home(), bagOf({}))).toBe(false);
    expect(s.log).toEqual([]);
  });

  test('if the rollback itself fails, the caller can see it and a retry puts both right', () => {
    const s = seeded();
    expect(storeSky(s, sky({ savedAt: 1 }), home(), bagOf({}))).toBe(true);
    expect(skyNeedsRetry(s)).toBe(false);
    let sets = 0;
    s.failSet = k => { if (k === SAVE_KEY) return true; if (k === SKY_KEY) return ++sets > 1; return false; }; // sky write ok, v3 fails, rollback fails
    expect(storeSky(s, sky({ savedAt: 2 }), home(), bagOf({}))).toBe(false);
    expect(skyNeedsRetry(s)).toBe(true);
    s.failSet = () => false;
    expect(storeSky(s, sky({ savedAt: 3 }), home(), bagOf({}))).toBe(true);
    expect(skyNeedsRetry(s)).toBe(false);
    expect(skyData(s)?.savedAt).toBe(3);
  });
});

describe('a damaged bag in the home save', () => {
  const fillBad = (s: MemStorage): void => { for (const k of [BAD_V3_KEY, `${BAD_V3_KEY}.2`, `${BAD_V3_KEY}.3`, `${BAD_V3_KEY}.4`]) s.data.set(k, 'other ' + k); };
  test('bag-only damage never stops the sky saving, even with every .bad slot full', () => {
    const s = seeded();
    const raw = JSON.parse(s.getItem(SAVE_KEY)!) as SaveData;
    raw.inventory[9999] = 3;
    s.data.set(SAVE_KEY, JSON.stringify(raw));
    expect(inspectSave(s.getItem(SAVE_KEY), [3])!.bagSkipped).toBeGreaterThan(0);
    fillBad(s);
    expect(storeSky(s, sky(), home(), bagOf({ [BlockId.Stone]: 7 }))).toBe(true);
    expect(stored(s).inventory[BlockId.Stone]).toBe(7);
    expect(s.getItem(SKY_KEY)).not.toBeNull();
  });
  test('lost builds that cannot be copied still do', () => {
    const s = seeded();
    const raw = JSON.parse(s.getItem(SAVE_KEY)!) as SaveData;
    raw.edits.push([1, 1, 1, 9999]);
    s.data.set(SAVE_KEY, JSON.stringify(raw));
    fillBad(s);
    expect(storeSky(s, sky(), home(), bagOf({ [BlockId.Stone]: 7 }))).toBe(false);
    expect(s.getItem(SKY_KEY)).toBeNull();
  });
});
