import { SKY_GEN, SKY_WORLD } from '../core/bounds';
import {
  SAVE_KEY, applySave, inspectSave, readKey, serialise, storeSave, withDinoProgress,
  type Applied, type SaveData, type SaveFlags, type SavedAnimalTuple,
} from '../core/save';
import type { SavedGrumps } from '../core/grumpSave';
import type { Friendship } from '../core/friendSave';
import type { Inventory } from '../core/inventory';
import { isStandable, settleCell, type Cell } from '../core/pathfind';
import { inFossilIsle } from '../core/fossilIsle';
import { inSkyTown } from '../core/skyTown';
import type { SkyLayout } from '../core/sky';
import { skyOpen, type StarWins } from '../core/skyGate';
import { readLand, readLandMark, readSky, setLand, skyNeedsRetry, skyUsable, storeSky, type Land, type SkySave } from '../core/skySave';
import type { GeneratedWorld } from '../core/worldgen';
import type { GenerateOptions } from '../render/genWorker';
import type { Game } from './game';
import type { WizardState } from './wizardTrade';

/**
 * Which land this page is in, and the one place that decides what a save writes. Everything that saves (the autosave,
 * the hidden-page save, forced saves, the trip through the arch, the update path, the grown-ups' copy) goes through
 * the LandSave made here at start, so a sky world can never reach the home save. All use of the sky save API is here.
 */
export type { Land };

// ---- opening a land ----

export interface OpenedLand {
  land: Land;
  seed: number;
  /** The save applied to its world, or null for a brand new game. */
  loaded: Applied | null;
  generated: GeneratedWorld;
  /** The islands, the arch and the dinosaurs' places; null at home. */
  sky: SkyLayout | null;
}

type Generate = {
  (seed: number, opts: GenerateOptions & { land: 'sky' }): Promise<GeneratedWorld & { sky: SkyLayout }>;
  (seed: number, opts?: GenerateOptions): Promise<GeneratedWorld>;
};

/** A sky that has not appeared after this long is given up, and home opens. */
export const SKY_OPEN_LIMIT_MS = 45_000;

const within = <T>(p: Promise<T>, ms: number): Promise<T> => new Promise<T>((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('the sky took too long')), ms);
  p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e as Error); });
});

/** Thrown by openLand when he travelled in another tab while this one was loading: nothing was written; load again. */
export class LandMoved extends Error {}

/**
 * Opens the land the marker names. `saved` is the home save, read first: it holds the wizard's wins (which unlock the
 * sky) and the shared bag. If the sky cannot be opened, or could not be saved, the marker goes back to home and home
 * opens in this same load: no reload, so no loop, and never a blank screen.
 */
export async function openLand(o: {
  storage: Storage | null; saved: SaveData | null; generate: Generate; onFallback?: (reason: string) => void;
  now?: () => number; limitMs?: number;
  /** The trip count read BEFORE `saved` was (null: it could not be read). */
  trips: number | null;
}): Promise<OpenedLand> {
  const { storage, saved, generate, onFallback } = o;
  const now = o.now ?? Date.now;
  const trips = o.trips ?? readLandMark(storage)?.trips ?? null;
  /** He has been through the arch in another tab since `saved` was read, so its bag may be old. */
  const moved = (): boolean => { const m = readLandMark(storage); return m !== null && trips !== null && m.trips !== trips; };
  if (saved && readLand(storage, saved.wizard ?? {}) === 'sky') {
    try {
      return await openSky(storage, saved, seed => within(generate(seed, { land: 'sky', onFallback }), o.limitMs ?? SKY_OPEN_LIMIT_MS), now,
        () => moved() || readLandMark(storage)?.land === 'home');
    } catch (e) {
      if (e instanceof LandMoved || moved()) throw new LandMoved();
      console.warn('Block Pals: the sky could not be opened, so home opens instead', e);
    }
  }
  // A marker that says sky when the sky is locked or cannot be saved is put right, so every tab agrees he is at home.
  if (readLandMark(storage)?.land === 'sky') setLand(storage, 'home');
  const seed = saved?.seed ?? 2026;
  const generated = await generate(seed, { onFallback });
  return { land: 'home', seed, generated, loaded: saved ? applySave(saved, now(), generated) : null, sky: null };
}

async function openSky(
  storage: Storage | null, home: SaveData, generate: (seed: number) => Promise<GeneratedWorld & { sky: SkyLayout }>, now: () => number,
  moved: () => boolean,
): Promise<OpenedLand> {
  if (!skyUsable(storage)) throw new Error('the sky could not be saved');
  const stored = readStoredSky(storage);
  const seed = stored?.seed ?? home.seed;
  const generated = await generate(seed);
  const at = generated.spawn;
  const sky: SkySave = stored ?? {
    version: 1, gen: SKY_GEN, seed, edits: [], player: { x: Math.floor(at.x) + 0.5, y: at.y, z: Math.floor(at.z) + 0.5 }, savedAt: now(),
  };
  // The home save's bag, flags and wizard with the sky's own edits, plants and place. The home animals and grumps stay at home.
  const { animals: _a, grumps: _g, friends: _f, grumpStats: _s, crops: _c, trees: _t, savedAt: _at, ...shared } = home;
  const loaded = applySave({ ...shared, edits: sky.edits, player: sky.player, crops: sky.crops, trees: sky.trees, savedAt: sky.savedAt }, now(), generated);
  const savedFeet: Cell = [Math.floor(sky.player.x), Math.floor(sky.player.y), Math.floor(sky.player.z)];
  const { town, fossil } = generated.sky;
  let setDown: Cell | undefined;
  if (sky.gen < 2 && inSkyTown(town, savedFeet)) setDown = town.square;
  else if (sky.gen < 3 && fossil && inFossilIsle(fossil, savedFeet)) setDown = fossil.centre;
  if (setDown && !isStandable(loaded.world, savedFeet)) {
    const [x, y, z] = settleCell(loaded.world, setDown);
    loaded.spawn = { x: x + 0.5, y, z: z + 0.5 };
  }
  // Making the islands takes seconds. If he travelled in another tab meanwhile, this bag is old and must not be written.
  if (moved()) throw new LandMoved();
  // Written once before he is let in, so he is never in a land that cannot save. It is what was stored (its own gen and
  // place too), so if the page closes now, the next load still moves him clear of the new terrain.
  if (!storeSky(storage, sky, home, loaded.inventory)) throw new Error('the sky could not be saved');
  // His edits win: if he had built where Professor Fossil now stands, the professor stands clear of it (as Orlo does at home).
  const settled = fossil && { ...fossil, wizardSpot: settleCell(loaded.world, fossil.wizardSpot) };
  return { land: 'sky', seed, generated, loaded, sky: { ...generated.sky, fossil: settled } };
}

/** Whether the arch may open: every star won, and a sky that this device can read and save. */
export const mayTravel = (storage: Storage | null, wizard: StarWins): boolean => skyOpen(wizard) && skyUsable(storage);

// ---- the sky save API's own answers, read in one place ----

/** The stored sky, or null for a first visit. One that is there but cannot be read (or is newer) is not a first visit: it throws. */
function readStoredSky(storage: Storage | null): SkySave | null {
  const r = readSky(storage);
  if (r.status === 'ok') return r.sky;
  // Damaged: skyUsable has already kept a copy of it, so he starts a fresh sky.
  if (r.status === 'none' || r.status === 'damaged') return null;
  throw new Error(`the stored sky is ${r.status}`);
}

// ---- one land, several tabs ----

/**
 * Every save asks this first. The marker is shared by all the tabs: when another tab has been through the arch, this one
 * writes nothing more and reloads to follow it (its old copy of the bag must never overwrite the newer one). The trip
 * count matters as much as the land: a sleeping home tab that missed home, sky, home would otherwise see "home" and
 * save its old bag over everything he collected.
 */
export class LandTab {
  private frozen = false;
  /** Normally this land. The other one when home opened because the sky could not, and the marker refused to change. */
  private readonly expected: Land;

  constructor(
    private readonly storage: Storage | null, readonly land: Land,
    /** The trip count read BEFORE the saves were (null: it could not be read, so the first one that can be counts). */
    private trips: number | null, private readonly follow: () => void,
  ) {
    const mark = readLandMark(storage);
    this.expected = mark && mark.trips === trips ? mark.land : land;
  }

  /** May this tab write? False while it is leaving; false, and it starts to follow, when he has travelled in another tab. */
  check(): boolean {
    if (this.frozen) return false;
    const now = readLandMark(this.storage);
    if (now === null) return true; // nothing is known to have changed
    this.trips ??= now.trips;
    if (now.trips === this.trips && (now.land === this.land || now.land === this.expected)) return true;
    this.frozen = true;
    this.follow();
    return false;
  }

  /** Marks the land he is going to. From here until the reload no save in this tab can run. */
  leaveFor(land: Land): boolean {
    if (this.frozen) return false;
    this.frozen = true;
    if (setLand(this.storage, land, true)) return true;
    this.frozen = false;
    return false;
  }

  /** The reload never came: look at the marker again. */
  release(): void {
    this.frozen = false;
    this.check();
  }
}

// ---- saving ----

export interface LandSave {
  /** Writes the land being played, now. */
  save(): boolean;
  /** True while a failed write could not be undone, so the autosave tries again even if he does nothing. */
  owed(): boolean;
  /** The live game as a v3 save: at home all of it, in the sky the stored home with the live bag. */
  snapshot(): string;
  /** The live sky, to go with `snapshot` in the grown-ups' copy; null at home. */
  skySnapshot(): string | null;
}

export function makeLandSave(o: {
  tab: LandTab; storage: Storage | null; game: Game; seed: number;
  /** The home save this page started from (always there in the sky). */
  saved: SaveData | null;
  flags: SaveFlags; wizard: WizardState; animals: () => SavedAnimalTuple[]; grumps: () => SavedGrumps; friendship?: Friendship; now?: () => number;
}): LandSave {
  const { tab, storage, game, seed, flags, wizard } = o;
  const now = o.now ?? Date.now;
  const isSkyWorld = game.world.sizeX === SKY_WORLD.x && game.world.sizeZ === SKY_WORLD.z;
  if (isSkyWorld !== (tab.land === 'sky')) throw new Error(`the ${tab.land} save was given the other land's world`);
  if (tab.land === 'home') {
    const live = (): SaveData => serialise(game, seed, flags, now(), o.animals(), wizard, o.grumps(), o.friendship);
    return { save: () => tab.check() && storeSave(storage, live()), owed: () => false, snapshot: () => JSON.stringify(live()), skySnapshot: () => null };
  }
  const home = o.saved;
  if (!home) throw new Error('the sky needs a home save');
  const sky = (): SkySave => {
    const farm = game.farm.records(); // first: this brings any pending growth into the world before the edits are read
    return {
      version: 1, gen: SKY_GEN, seed, edits: game.world.edits(), player: { ...game.player.pos },
      crops: farm.crops.map(c => [c.x, c.y, c.z, c.p]), trees: farm.trees.map(t => [t.x, t.y, t.z, t.stage, t.p]), savedAt: now(),
    };
  };
  return {
    save: () => tab.check() && storeSky(storage, sky(), home, game.inventory, wizard),
    owed: () => skyNeedsRetry(storage),
    snapshot: () => JSON.stringify(withBag(storedHome(storage) ?? home, game.inventory, wizard)),
    skySnapshot: () => JSON.stringify(sky()),
  };
}

const storedHome = (storage: Storage | null): SaveData | null => {
  const r = storage ? readKey(storage, SAVE_KEY) : null;
  return r?.ok ? inspectSave(r.raw, [3])?.data ?? null : null;
};

function withBag(home: SaveData, bag: Inventory, live: WizardState): SaveData {
  const { items: _i, itemOrder: _o, ...rest } = home;
  const itemOrder = bag.itemOrder();
  const wizard = withDinoProgress(home.wizard, live);
  return { ...rest, ...(wizard && { wizard }), inventory: bag.toJSON(), order: bag.order(), ...(itemOrder.length > 0 ? { items: bag.itemsToJSON(), itemOrder } : {}) };
}
