import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SKY_GEN } from '../../src/core/bounds';
import { BlockId } from '../../src/core/blocks';
import { ItemId } from '../../src/core/items';
import { STAR_BLOCKS } from '../../src/core/mythical';
import { isStandable } from '../../src/core/pathfind';
import type { SkySave } from '../../src/core/skySave';
import gen1Hashes from '../core/skyGen1Hashes.json';
import { mulberry32 } from '../../src/core/rng';
import { LAND_KEY, SAVE_KEY, SKY_KEY, readSave, startAutosaver, storeSave, type SaveData } from '../../src/core/save';
import { readLandMark, setLand } from '../../src/core/skySave';
import { generateSky } from '../../src/core/sky';
import { World } from '../../src/core/world';
import { generateWorld } from '../../src/core/worldgen';
import { DinoHerd } from '../../src/game/dinos';
import { Game } from '../../src/game/game';
import { LandMoved, LandTab, makeLandSave, mayTravel, openLand, type Land, type OpenedLand } from '../../src/game/land';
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
  openLand({ storage: as(store), trips: readLandMark(as(store))?.trips ?? null, saved: readSave(as(store)), generate: generate as never, now: () => 2_000_000, ...over });

beforeEach(() => {
  store = new Store();
  store.setItem(SAVE_KEY, JSON.stringify(homeSave()));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

/** The page's wiring, as main.ts does it. */
function play(o: OpenedLand, follow = vi.fn(), now = () => 3_000_000, trips = readLandMark(as(store))!.trips) {
  const game = new Game({ ...(o.loaded ?? o.generated), sky: o.sky });
  const wizard = o.loaded?.wizard ?? newWizardState();
  const tab = new LandTab(as(store), o.land, trips, follow);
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
    expect(JSON.parse(store.getItem(SKY_KEY)!)).toMatchObject({ gen: SKY_GEN });
  });
  it('loads generation 1 edits unchanged and settles a player buried by the town nearby', async () => {
    for (const [seed] of gen1Hashes as [number, string][]) {
      const generated = generateSky(seed);
      expect(generated.sky.town, String(seed)).toBeDefined();
      const [x, y, z] = generated.sky.town.square;
      const sky: SkySave = {
        version: 1, gen: 1, seed, savedAt: 1_500_000,
        player: { x: x + 0.5, y: y - 1, z: z + 0.5 },
        edits: [[x, y - 2, z, BlockId.Planks], [x + 1, y - 1, z, BlockId.Air],
          [x + 2, y, z, BlockId.Air], [64, 12, 72, BlockId.WoolRed]],
      };
      expect(generated.world.get(x, y - 1, z)).toBe(BlockId.PathStone);
      store.setItem(LAND_KEY, 'sky');
      const raw = JSON.stringify(sky, null, 2);
      store.setItem(SKY_KEY, raw);
      const o = await open({ generate: async () => generated });
      expect(o.land, String(seed)).toBe('sky');
      // The check that this land can save writes back exactly what was stored, generation and place included.
      expect(JSON.parse(store.getItem(SKY_KEY)!)).toMatchObject({ gen: 1, player: sky.player, edits: sky.edits, savedAt: sky.savedAt });
      const p = play(o);
      expect(o.loaded!.offlineMs).toBe(500_000);
      expect(p.game.world.edits()).toEqual(sky.edits);
      expect(p.game.world.isDirty()).toBe(false);
      for (const [ex, ey, ez, id] of sky.edits) expect(p.game.world.get(ex, ey, ez)).toBe(id);
      const feet = p.game.player.feetCell();
      expect(isStandable(p.game.world, feet), String(seed)).toBe(true);
      expect(Math.hypot(feet[0] - x, feet[2] - z)).toBeLessThanOrEqual(2);
      expect(p.save.save()).toBe(true);
      expect(JSON.parse(store.getItem(SKY_KEY)!)).toMatchObject({ gen: SKY_GEN, edits: sky.edits });
    }
  });

  describe('the fossil island save migration', () => {
    const generated = generateSky(2026);
    const fossil = generated.sky.fossil!;
    const [x, y, z] = fossil.centre;
    const [bx, by, bz] = fossil.bridge.cells[0];
    const [tx, ty, tz] = generated.sky.town.square;
    const reopen = async (gen: number, player: SkySave['player'], edits: SkySave['edits'] = []) => {
      const sky: SkySave = { version: 1, gen, seed: 2026, edits, player, savedAt: 1_500_000 };
      store.setItem(LAND_KEY, 'sky');
      store.setItem(SKY_KEY, JSON.stringify(sky));
      const world = generated.world;
      const pristine = World.fromBuffer(world.sizeX, world.sizeY, world.sizeZ, world.buffer.slice());
      const opened = await open({ generate: async () => ({ ...generated, world: pristine }) });
      expect(opened.land).toBe('sky');
      expect(JSON.parse(store.getItem(SKY_KEY)!)).toEqual(sky);
      return opened;
    };

    it.each([[1, x, y, z], [2, x, y, z], [2, bx, by, bz]])(
      'sets a gen %i player down safely after replaying island, bridge and distant edits', async (gen, px, py, pz) => {
        const edits: SkySave['edits'] = [
          [x, y - 1, z, BlockId.Air], [x + 1, y, z, BlockId.Planks],
          [bx, by - 1, bz, BlockId.Bricks], [64, 12, 72, BlockId.WoolRed],
        ];
        const o = await reopen(gen, { x: px + 0.5, y: py - 1, z: pz + 0.5 }, edits);
        const p = play(o);
        const feet = p.game.player.feetCell();
        expect(isStandable(p.game.world, feet)).toBe(true);
        expect(Math.hypot(feet[0] - x, feet[2] - z)).toBeLessThanOrEqual(2);
        expect(p.game.world.isDirty()).toBe(false);
        for (const [ex, ey, ez, id] of edits) expect(p.game.world.get(ex, ey, ez)).toBe(id);
        expect(p.save.save()).toBe(true);
        expect(JSON.parse(store.getItem(SKY_KEY)!)).toMatchObject({ gen: SKY_GEN, edits });
      },
    );

    it('moves Professor Fossil clear of anything already built where he now stands, and it can still be dug', async () => {
      const [wx, wy, wz] = fossil.wizardSpot;
      const edits: SkySave['edits'] = [[wx, wy, wz, BlockId.Planks], [wx, wy + 1, wz, BlockId.Planks]];
      const o = await reopen(2, generated.spawn, edits);
      const spot = o.sky!.fossil!.wizardSpot;
      expect(isStandable(o.loaded!.world, spot)).toBe(true);
      expect(spot).not.toEqual(fossil.wizardSpot);
      for (const [ex, ey, ez, id] of edits) expect(o.loaded!.world.get(ex, ey, ez)).toBe(id);
      // Untouched, he stands where the island puts him.
      expect((await reopen(2, generated.spawn)).sky!.fossil!.wizardSpot).toEqual(fossil.wizardSpot);
    });

    it('keeps a gen 2 position that is still safe after edits', async () => {
      const player = { x: x + 0.25, y: y - 1, z: z + 0.25 };
      const o = await reopen(2, player, [[x, y - 1, z, BlockId.Air]]);
      expect(o.loaded!.spawn).toEqual(player);
    });

    it.each([[2, tx, ty, tz], [SKY_GEN, x, y, z]])(
      'uses normal spawn for a gen %i position buried in already-generated terrain', async (gen, px, py, pz) => {
        const o = await reopen(gen, { x: px + 0.5, y: py - 1, z: pz + 0.5 });
        expect(o.loaded!.spawn).toEqual(generated.spawn);
      },
    );
  });

  it('keeps a higher generation on load and on the next save', async () => {
    store.setItem(LAND_KEY, 'sky');
    const raw = JSON.stringify({ version: 1, gen: SKY_GEN + 1, seed: 1, edits: [], player: { x: 5.5, y: 2, z: 5.5 } }, null, 2);
    store.setItem(SKY_KEY, raw);
    const p = play(await open());
    expect(p.game.player.pos).toEqual({ x: 5.5, y: 2, z: 5.5 });
    expect(JSON.parse(store.getItem(SKY_KEY)!)).toMatchObject({ gen: SKY_GEN + 1 });
    expect(p.save.save()).toBe(true);
    expect(JSON.parse(store.getItem(SKY_KEY)!)).toMatchObject({ gen: SKY_GEN + 1 });
  });

  it('an existing sky that cannot be written is not entered: home opens instead', async () => {
    store.setItem(LAND_KEY, 'sky');
    store.setItem(SKY_KEY, JSON.stringify({ version: 1, gen: 1, seed: 1, edits: [], player: { x: 5.5, y: 2, z: 5.5 }, savedAt: 1 }));
    const real = store.setItem.bind(store);
    const spy = vi.spyOn(store, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === SKY_KEY) throw new Error('full');
      real(k, v);
    });
    const o = await open();
    spy.mockRestore();
    expect(o.land).toBe('home');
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

describe('he travels in another tab while this one is still loading', () => {
  const during = (act: () => void) => ({
    generate: async (s: number, p?: { land?: Land }) => { if (p?.land === 'sky') { act(); return generateSky(s); } return generateWorld(s); },
  });
  it.each([
    ['sky, home', ['home']], ['sky, home, sky', ['home', 'sky']],
  ] as const)('%s: the old bag is not written, and it loads again', async (_n, trips) => {
    store.setItem(LAND_KEY, 'sky:1');
    let after = new Map<string, string>();
    await expect(open(during(() => {
      storeSave(as(store), homeSave({ inventory: { [BlockId.Planks]: 5, [BlockId.Grass]: 9 }, order: [BlockId.Planks, BlockId.Grass] }));
      for (const t of trips) setLand(as(store), t, true);
      after = new Map(store.map);
    }))).rejects.toBeInstanceOf(LandMoved);
    expect(store.map).toEqual(after);
    expect((await open()).loaded!.inventory.count(BlockId.Grass)).toBe(9);
  });
  it('nor does a failed sky mark home over the other tab\'s trip', async () => {
    store.setItem(LAND_KEY, 'sky:1');
    await expect(open(during(() => { setLand(as(store), 'home', true); setLand(as(store), 'sky', true); throw new Error('no'); }))).rejects.toBeInstanceOf(LandMoved);
    expect(store.getItem(LAND_KEY)).toBe('sky:3');
  });
  it('a trip made between reading the save and opening counts too', async () => {
    store.setItem(LAND_KEY, 'sky:3');
    await expect(open({ trips: 1 })).rejects.toBeInstanceOf(LandMoved);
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
  it('in the sky: Professor Fossil\'s wins and bones are kept, never lowered, and nothing else of the wizard changes', async () => {
    store.setItem(LAND_KEY, 'sky');
    const o = await open(), p = play(o);
    Object.assign(o.loaded!.wizard, { dino: { solved: 3, clean: 2 }, bones: 3, dinoBlocks: { [BlockId.Amber]: 2 }, solved: 99 });
    p.game.inventory.add(BlockId.Amber, 2);
    expect(p.save.save()).toBe(true);
    const won = { dino: { solved: 3, clean: 2 }, bones: 3, dinoBlocks: { [BlockId.Amber]: 2 } };
    const stored = () => JSON.parse(store.getItem(SAVE_KEY)!);
    expect(stored().wizard).toMatchObject({ ...won, starBlocks: allStars });
    expect(stored().wizard.solved ?? 0).toBe(homeSave().wizard?.solved ?? 0);
    expect(JSON.parse(p.save.snapshot()).wizard).toMatchObject(won); // the grown-ups' copy has them too
    // Both the next trip and the home land start from them.
    expect((await open()).loaded!.wizard).toMatchObject(won);
    store.setItem(LAND_KEY, 'home');
    expect((await open()).loaded!.wizard).toMatchObject(won);
    // An older page still open with fewer never takes any away.
    Object.assign(o.loaded!.wizard, { dino: { solved: 1, clean: 1 }, bones: 1 });
    store.setItem(LAND_KEY, 'sky');
    p.save.save();
    expect(stored().wizard).toMatchObject({ dino: won.dino, bones: 3 });
    expect(stored().inventory[BlockId.Amber]).toBe(2);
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
    expect(() => makeLandSave({ ...args, tab: new LandTab(as(store), 'home', 0, () => {}), game: new Game(generateSky(1)) })).toThrow();
    expect(() => makeLandSave({ ...args, tab: new LandTab(as(store), 'sky', 0, () => {}), game: new Game(o.generated) })).toThrow();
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
  it('a sleeping home tab that missed home, sky, home does not wipe what he collected', async () => {
    const asleep = play(await open());
    const first = play(await open());
    expect(first.save.save() && first.tab.leaveFor('sky')).toBe(true);
    const up = play(await open());
    expect(up.tab.land).toBe('sky');
    up.game.inventory.add(BlockId.Grass, 7);
    expect(up.save.save() && up.tab.leaveFor('home')).toBe(true);
    expect(store.getItem(LAND_KEY)).toBe('home:2');
    const before = new Map(store.map);
    expect([asleep.save.save(), asleep.save.save()]).toEqual([false, false]);
    expect(store.map).toEqual(before);
    expect(asleep.follow).toHaveBeenCalledTimes(1);
    const followed = play(await open()); // its reload
    expect(followed.game.inventory.count(BlockId.Grass)).toBe(7);
    expect(followed.save.save()).toBe(true);
    expect(followed.follow).not.toHaveBeenCalled();
  });
  it('nor does a sleeping sky tab that missed sky, home, sky, or one that was still loading during the trip', async () => {
    setLand(as(store), 'sky', true);
    const asleep = play(await open());
    setLand(as(store), 'home', true);
    setLand(as(store), 'sky', true);
    expect(asleep.save.save()).toBe(false);
    const loading = play(await open(), vi.fn(), undefined, 1); // read trip 1, and the others happened before it was ready
    expect(loading.save.save()).toBe(false);
    expect(loading.follow).toHaveBeenCalledTimes(1);
  });
  it('a reset clears the count, and a tab from before it does not save the old game back', async () => {
    setLand(as(store), 'sky', true); setLand(as(store), 'home', true);
    const old = play(await open());
    store.clear();
    expect(old.save.save()).toBe(false);
    expect(store.map.size).toBe(0);
    expect(readLandMark(as(store))).toEqual({ land: 'home', trips: 0 });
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
