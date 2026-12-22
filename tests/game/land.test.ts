import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { ItemId } from '../../src/core/items';
import { STAR_BLOCKS } from '../../src/core/mythical';
import { mulberry32 } from '../../src/core/rng';
import { LAND_KEY, SAVE_KEY, SKY_KEY, readSave, startAutosaver, storeSave, type SaveData } from '../../src/core/save';
import { generateSky } from '../../src/core/sky';
import { generateWorld } from '../../src/core/worldgen';
import { DinoHerd } from '../../src/game/dinos';
import { Game } from '../../src/game/game';
import { LandTab, makeLandSave, mayTravel, openLand, type Land, type OpenedLand } from '../../src/game/land';
import { newWizardState } from '../../src/game/wizardTrade';

class Store {
  map = new Map<string, string>();
  refuse: (key: string) => boolean = () => false;
  get length() { return this.map.size; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { if (this.refuse(k)) throw new Error('quota'); this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
}
const allStars = Object.fromEntries(STAR_BLOCKS.map(id => [id, 1]));
const HOME_EDIT: [number, number, number, number] = [100, 60, 100, BlockId.Planks];
const homeSave = (over: Partial<SaveData> = {}): SaveData => ({
  version: 3, gen: 4, origin: [48, 48, 48], seed: 2026, edits: [HOME_EDIT], inventory: { [BlockId.Planks]: 5 }, order: [BlockId.Planks],
  player: { x: 90.5, y: 58, z: 122.5 }, savedAt: 1_000_000, crops: [[120, 54, 84, 1000]], flags: { ledToVillage: true },
  wizard: { starBlocks: allStars }, animals: [[0, 115, 54, 100, 0, 1]], ...over,
});
let store: Store;
const as = (s: Store): Storage => s as unknown as Storage;
const generate = vi.fn(async (seed: number, opts?: { land?: Land }) => (opts?.land === 'sky' ? generateSky(seed) : generateWorld(seed)));
const open = (over: object = {}): Promise<OpenedLand> =>
  openLand({ storage: as(store), saved: readSave(as(store)), generate: generate as never, now: () => 2_000_000, ...over });

beforeEach(() => {
  store = new Store();
  store.setItem(SAVE_KEY, JSON.stringify(homeSave()));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

/** The page's wiring, as main.ts does it. */
function play(o: OpenedLand, follow = vi.fn(), now = () => 3_000_000) {
  const game = new Game({ ...(o.loaded ?? o.generated), sky: o.sky });
  const wizard = o.loaded?.wizard ?? newWizardState();
  const tab = new LandTab(as(store), o.land, () => wizard, follow);
  const save = makeLandSave({
    tab, storage: as(store), game, seed: o.seed, saved: readSave(as(store)), flags: o.loaded!.flags, wizard,
    animals: () => [], grumps: () => o.loaded!.grumps, now,
  });
  return { game, tab, save, follow };
}

describe('openLand', () => {
  it('home without a marker; the sky with one, with his bag and none of his home plants or edits', async () => {
    expect((await open()).land).toBe('home');
    store.setItem(LAND_KEY, 'sky');
    const o = await open();
    expect(o.land).toBe('sky');
    expect(o.sky!.islands.length).toBeGreaterThan(5);
    expect(o.loaded!.inventory.count(BlockId.Planks)).toBe(5);
    expect(o.loaded!.world.edits()).toEqual([]);
    expect(o.loaded!.farm.crops).toEqual([]);
    expect(o.loaded!.offlineMs).toBe(0);
    expect(store.getItem(SKY_KEY)).not.toBeNull(); // written once before he is let in
  });
  it('the sky is locked without all eight stars, and the marker is put right', async () => {
    store.setItem(SAVE_KEY, JSON.stringify(homeSave({ wizard: { starBlocks: { ...allStars, [STAR_BLOCKS[7]]: 0 } } })));
    store.setItem(LAND_KEY, 'sky');
    expect((await open()).land).toBe('home');
    expect(store.getItem(LAND_KEY)).toBe('home');
  });
  it.each([
    ['fails', { generate: async (s: number, p?: { land?: Land }) => { if (p?.land === 'sky') throw new Error('no'); return generateWorld(s); } }],
    ['never answers', { generate: (s: number, p?: { land?: Land }) => (p?.land === 'sky' ? new Promise(() => {}) : Promise.resolve(generateWorld(s))), limitMs: 20 }],
  ])('home opens in the same load when making the sky %s', async (_n, over) => {
    store.setItem(LAND_KEY, 'sky');
    const before = store.getItem(SAVE_KEY);
    const o = await open(over);
    expect(o.land).toBe('home');
    expect(o.loaded!.world.get(100, 60, 100)).toBe(BlockId.Planks);
    expect(store.getItem(LAND_KEY)).toBe('home');
    expect(store.getItem(SAVE_KEY)).toBe(before);
  });
  it('home opens, and the arch stays shut, when the sky save is from a newer build or cannot be written', async () => {
    const wizard = { starBlocks: allStars };
    expect(mayTravel(as(store), wizard)).toBe(true);
    store.setItem(LAND_KEY, 'sky');
    store.setItem(SKY_KEY, JSON.stringify({ version: 9 }));
    expect((await open()).land).toBe('home');
    expect(mayTravel(as(store), wizard)).toBe(false);
    expect(store.getItem(SKY_KEY)).toBe(JSON.stringify({ version: 9 }));
    store.removeItem(SKY_KEY);
    store.setItem(LAND_KEY, 'sky');
    store.refuse = k => k === SKY_KEY;
    expect((await open()).land).toBe('home');
  });
});

describe('what a save writes', () => {
  it('in the sky: the sky and the bag, with every home field (savedAt too) unchanged', async () => {
    store.setItem(LAND_KEY, 'sky');
    const p = play(await open());
    p.game.world.set(64, 12, 72, BlockId.Air);
    p.game.inventory.add(BlockId.Grass, 1);
    expect(p.save.save()).toBe(true);
    const v3 = JSON.parse(store.getItem(SAVE_KEY)!), want = homeSave();
    expect(v3.inventory).toEqual({ [BlockId.Planks]: 5, [BlockId.Grass]: 1 });
    for (const k of ['edits', 'player', 'crops', 'animals', 'savedAt', 'seed', 'flags'] as const) expect(v3[k], k).toEqual(want[k]);
    expect(v3.wizard.starBlocks).toEqual(allStars);
    expect(JSON.parse(store.getItem(SKY_KEY)!)).toMatchObject({ edits: [[64, 12, 72, 0]], savedAt: 3_000_000 });
  });
  it('sky plants catch up on return, and home plants from when he left home', async () => {
    store.setItem(LAND_KEY, 'sky');
    play(await open()).save.save();
    expect((await open({ now: () => 3_060_000 })).loaded!.offlineMs).toBe(60_000);
    store.setItem(LAND_KEY, 'home');
    expect((await open({ now: () => 3_060_000 })).loaded!.offlineMs).toBe(2_060_000);
  });
  it('a sky world can never be given to the home save, nor home to the sky', async () => {
    const o = await open();
    const args = { storage: as(store), seed: 1, saved: homeSave(), flags: { ledToVillage: true }, wizard: newWizardState(), animals: () => [], grumps: () => o.loaded!.grumps };
    expect(() => makeLandSave({ ...args, tab: new LandTab(as(store), 'home', () => ({}), () => {}), game: new Game(generateSky(1)) })).toThrow();
    expect(() => makeLandSave({ ...args, tab: new LandTab(as(store), 'sky', () => ({}), () => {}), game: new Game(o.generated) })).toThrow();
  });
  it('the grown-ups\' copy pairs the live bag with the live sky, on the stored home', async () => {
    store.setItem(LAND_KEY, 'sky');
    const p = play(await open());
    store.refuse = () => true;
    p.game.world.set(64, 12, 72, BlockId.Air);
    p.game.inventory.add(BlockId.Grass, 1);
    expect(p.save.save()).toBe(false);
    const v3 = JSON.parse(p.save.snapshot());
    expect(v3.edits).toEqual([HOME_EDIT]);
    expect(v3.inventory[BlockId.Grass]).toBe(1);
    expect(JSON.parse(p.save.skySnapshot()!).edits).toEqual([[64, 12, 72, 0]]);
  });
  it('a failed write that could not be undone stays owed, and the autosave tries again by itself', async () => {
    store.setItem(LAND_KEY, 'sky');
    const p = play(await open());
    vi.useFakeTimers();
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
    try {
      const stop = startAutosaver({ game: p.game, storage: as(store), write: p.save.save, state: () => [p.save.owed()] });
      p.game.world.set(64, 12, 72, BlockId.Air);
      let skyWrites = 0;
      store.refuse = k => k === SAVE_KEY || (k === SKY_KEY && ++skyWrites > 1);
      expect(p.save.save()).toBe(false);
      expect(p.save.owed()).toBe(true);
      p.game.world.markClean(); // nothing else would ask for a save
      store.refuse = () => false;
      vi.advanceTimersByTime(10_000);
      expect(p.save.owed()).toBe(false);
      stop();
    } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
});

describe('two tabs', () => {
  it('a tab whose land has changed under it writes nothing and follows, once', async () => {
    const p = play(await open());
    expect(p.save.save()).toBe(true);
    store.setItem(LAND_KEY, 'sky');
    const before = new Map(store.map);
    expect([p.save.save(), p.save.save()]).toEqual([false, false]);
    expect(store.map).toEqual(before);
    expect(p.follow).toHaveBeenCalledTimes(1);
  });
  it('even when only the other tab knows about the stars', async () => {
    store.setItem(SAVE_KEY, JSON.stringify(homeSave({ wizard: {} })));
    const p = play(await open());
    storeSave(as(store), homeSave());
    store.setItem(LAND_KEY, 'sky');
    expect(p.tab.check()).toBe(false);
  });
  it('the travelling tab does not trip over its own marker, and saves nothing more', async () => {
    const p = play(await open());
    expect(p.tab.leaveFor('sky')).toBe(true);
    const before = new Map(store.map);
    expect(p.save.save()).toBe(false);
    expect(store.map).toEqual(before);
    expect(p.follow).not.toHaveBeenCalled();
    p.tab.release(); // the reload never came
    expect(p.follow).toHaveBeenCalledTimes(1);
  });
  it('a marker that cannot be written leaves him where he is, still saving', async () => {
    const p = play(await open());
    store.refuse = k => k === LAND_KEY;
    expect(p.tab.leaveFor('sky')).toBe(false);
    expect(p.save.save()).toBe(true);
  });
  it('home opened because the sky failed, with a marker that refuses to change: no following, no loop', async () => {
    store.setItem(LAND_KEY, 'sky');
    store.refuse = k => k === LAND_KEY;
    const p = play(await open({ generate: async (s: number, o?: { land?: Land }) => { if (o?.land === 'sky') throw new Error('no'); return generateWorld(s); } }));
    expect(p.save.save()).toBe(true);
    expect(p.follow).not.toHaveBeenCalled();
  });
});

describe('playing in the sky', () => {
  const g = generateSky(2026);
  const game = new Game(g);
  it('nowhere counts as deep underground, not even the cloud floor under an island', () => {
    game.player.pos = { x: 64.5, y: 2, z: 64.5 };
    game.update(0.016);
    expect(game.isDeep()).toBe(false);
  });
  it('a dinosaur is petted by a tap, by an offered snack (never eaten up) or by the pad', () => {
    const dinos = game.dinos = new DinoHerd(g.sky, mulberry32(1));
    game.inventory.add(ItemId.Apple, 2);
    const patted = (): number => dinos.update({ world: g.world, player: null, dt: 2 }).length;
    game.applyIntent({ kind: 'pet', animal: 0 });
    expect(patted()).toBe(1);
    game.selected = ItemId.Apple;
    game.applyIntent({ kind: 'feed', animal: 0 });
    expect(patted()).toBe(1);
    const d = dinos.dinos[0];
    game.player.pos = { x: d.x, y: d.y, z: d.z - 1.5 };
    game.player.heading = 0;
    game.padAction('place');
    expect(patted()).toBe(1);
    expect(game.inventory.count(ItemId.Apple)).toBe(2);
  });
});
