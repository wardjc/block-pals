import type { CropRec, TreeRec } from '../game/farm';
import type { Game } from '../game/game';
import type { WizardState } from '../game/wizardTrade';
import { BLOCKS, BlockId, isCarriable } from './blocks';
import { BONES_MAX, DINO_BLOCKS } from './dino';
import { FOLK, PRESENTS, cleanFriendship, friendState, mergeFriendship, type FriendState, type Friendship } from './friendSave';
import { LEGACY_WORLD, ORIGIN, V2_WORLD, WORLD } from './bounds';
import { GrowthClock, STAGE_MS, TREE_STAGE_MS } from './growth';
import { Inventory, MAX_STACK } from './inventory';
import { cleanGrumpFields, grumpsOf, isDefaultStats, mergeGrumpProgress, type SavedFriend, type SavedGrump, type SavedGrumps, type SavedGrumpStats } from './grumpSave';
import { isItemId } from './items';
import { STAR_BLOCKS } from './mythical';
import { isStandable, settleCell, type Cell } from './pathfind';
import type { TowerInfo } from './tower';
import type { Rect, VillageLayout } from './village';
import type { World } from './world';
import type { CaveLayout } from './caves';
import { GEN_VERSION, generateWorld, type GeneratedWorld } from './worldgen';

/**
 * Version 3 (the bigger, deeper world) lives under its OWN key. The v1 and v2 keys are never
 * written, changed or deleted by this build (only the grown-ups' reset removes them), so rolling
 * the app back to an older build still finds his untouched save and nothing is lost. An older
 * build treats an unknown version as corrupt and would overwrite it, which is why v3 must not
 * share the v2 key.
 */
export const SAVE_KEY = 'blockpals.save.v3';
/** Step 1 and 2 saves: read only, never written. */
export const V2_SAVE_KEY = 'blockpals.save.v2';
/** v1 saves: read only, never written. */
export const LEGACY_SAVE_KEY = 'blockpals.save.v1';
/** Raw copy of the v2 payload, written once when it is first migrated, never overwritten. */
export const BACKUP_V2_KEY = 'blockpals.save.v2.backup';
/** Raw copy of the v1 payload, written once when it is first migrated, never overwritten. */
export const BACKUP_KEY = 'blockpals.save.v1.backup';
/** Raw copy of a damaged v3 payload, kept before anything replaces it; never overwritten (spares: .2 to .4). */
export const BAD_V3_KEY = 'blockpals.save.v3.bad';
/** The step 2 build kept damaged v2 payloads here. This build never writes them; the reset clears them. */
export const BAD_V2_KEY = 'blockpals.save.v2.bad';
/** The sky land's own save (its own version, its own key; see skySave.ts). v3 above is never changed by it, except the bag. */
export const SKY_KEY = 'blockpals.sky.v1';
/** Which land the next load opens in: `home` or `sky` (see skySave.ts). */
export const LAND_KEY = 'blockpals.land.v1';
/** Raw copy of a damaged sky payload, kept before anything replaces it; never overwritten (spares: .2 to .4). */
export const BAD_SKY_KEY = 'blockpals.sky.v1.bad';
export const spares = (key: string): string[] => [key, `${key}.2`, `${key}.3`, `${key}.4`];
/** What a visitor dug and our player is still owed (src/net/visitorBag.ts), and an unreadable one kept aside. */
export const VISITOR_KEY = 'blockpals.visitor.v1';
export const BAD_VISITOR_KEY = `${VISITOR_KEY}.bad`;
/** Every key a reset has to clear. */
export const ALL_SAVE_KEYS: readonly string[] = [
  SAVE_KEY, V2_SAVE_KEY, LEGACY_SAVE_KEY, BACKUP_V2_KEY, BACKUP_KEY, ...spares(BAD_V3_KEY), ...spares(BAD_V2_KEY),
  SKY_KEY, LAND_KEY, ...spares(BAD_SKY_KEY), VISITOR_KEY, BAD_VISITOR_KEY,
];

/** Where meadow cell (0, 0, 0) sits in a v3 world. Written always; a v3 save is never shifted again. */
const SAVE_ORIGIN: [number, number, number] = [ORIGIN.x, ORIGIN.y, ORIGIN.z];

/** Hint names the farm and the caves (digDown, gemFound) may save; anything else in a save is ignored. */
export const HINT_NAMES: readonly string[] = ['plantSome', 'needWaterSun', 'cropReady', 'holdOutFood', 'tryMunch', 'digDown', 'gemFound',
  'grumpArrives', 'plantsWaiting', 'craftWeapon', 'pickWeapon', 'friendMade', 'bakeryShop', 'blockShop',
  'bucketMade', 'firstPour', 'pondBucket'];
/** More crop or tree records than this in a save are ignored (the plants still exist as blocks). */
export const MAX_FARM_RECORDS = 2000;

/** Hint names the wizard step may save (Pip's tower light line, the tower hint); anything else is ignored. */
export const WIZARD_HINT_NAMES: readonly string[] = ['seeLight', 'towerHint'];
/** Wizard counters are whole numbers from 0 to this (clamped). */
export const WIZARD_COUNT_MAX = 100_000;

/** What a save may hold about the wizard. Every field is optional: a missing or bad one means its default. */
export interface SavedWizard {
  gift?: boolean; met?: boolean; led?: boolean; solved?: number; clean?: number; bought?: number; hints?: string[];
}

interface SavedWizardV3 extends SavedWizard {
  star?: WizardState['star'];
  starBlocks?: WizardState['starBlocks'];
  dino?: WizardState['dino'];
  bones?: number;
  dinoBlocks?: WizardState['dinoBlocks'];
}

export interface SaveFlags {
  ledToVillage: boolean; fernSeeds?: boolean; hints?: string[];
  /** He has been underground (7h). */
  cavesSeen?: boolean;
  /** He has found the old hideout (7h). */
  ruinFound?: boolean;
}

/** kind 0..3 (chicken, cow, sheep, pig), x, y, z, giftIn seconds, variant. */
export type SavedAnimalTuple = [number, number, number, number, number, number];

export interface SaveDataV1 {
  version: 1;
  seed: number;
  edits: Array<[number, number, number, number]>;
  inventory: Record<number, number>;
  player: { x: number; y: number; z: number };
  order?: number[];
}

/** The step 1 and step 2 save (meadow coordinates in the 96 x 20 x 96 world). Read only. */
export interface SaveDataV2 {
  version: 2;
  /** Generator version that made the world the edits sit on. */
  gen: number;
  seed: number;
  edits: Array<[number, number, number, number]>;
  inventory: Record<number, number>;
  player: { x: number; y: number; z: number };
  /** Hotbar order (first collected first). Optional: saves before the final review lack it. */
  order?: number[];
  /** Item kinds in the bag (seeds, food, wool and so on). Optional and additive: absent in saves from step 1. */
  items?: Record<number, number>;
  /** Item order, first obtained first (emptied kinds keep their place). */
  itemOrder?: number[];
  /** Milliseconds since the epoch when this was written; offline growth is counted from it (capped at 8 h). */
  savedAt?: number;
  /** x, y, z, progress ms toward the next stage. The plants themselves are blocks in `edits`. */
  crops?: Array<[number, number, number, number]>;
  /** x, y, z (trunk base), stage 0..3, progress ms. */
  trees?: Array<[number, number, number, number, number]>;
  animals?: SavedAnimalTuple[];
  flags: SaveFlags;
  /** The wizard's gift, visit, lead, puzzle counters and hints. Optional and additive: absent until anything differs from the defaults. */
  wizard?: SavedWizard;
}

/**
 * Version 3: the bigger, deeper world (192 x 68 x 192). Every coordinate is a WORLD coordinate; the
 * old meadow sits at `origin`. The fields are the v2 fields plus origin and migratedFrom.
 */
export interface SaveData extends Omit<SaveDataV2, 'version' | 'wizard'> {
  version: 3;
  wizard?: SavedWizardV3;
  /** Where meadow cell (0, 0, 0) sits: always [48, 48, 48] (informational: a v3 save is never shifted). */
  origin: [number, number, number];
  /** Set when this save was made by migrating an older one. */
  migratedFrom?: 1 | 2;
  /** The grumps step (additive, optional): kind, x, y, z (tenths), mood. At most 3, inside the farm zone. */
  grumps?: SavedGrump[];
  /** Kind, variant, x, y, z (tenths), seconds to the next job. At most 5; never dropped for a bad place. */
  friends?: SavedFriend[];
  /** Cheered-up count, spawn timer, spawn interval, first met. Timers are never counted down offline. */
  grumpStats?: SavedGrumpStats;
  /** Hearts, presents and the current job (additive, optional; see friendSave.ts). Absent means no hearts yet. */
  friendship?: Friendship;
}

export function serialise(
  game: Game, seed: number, flags: SaveFlags = { ledToVillage: false }, now: number = Date.now(), animals?: SavedAnimalTuple[],
  wizard?: WizardState, grumps?: SavedGrumps, friendship?: Friendship,
): SaveData {
  // Records first: this brings any pending plant growth into the world before the edits are read.
  const farm = game.farm.records();
  const items = game.inventory.itemsToJSON();
  const itemOrder = game.inventory.itemOrder();
  const data: SaveData = {
    version: 3,
    gen: GEN_VERSION,
    origin: [...SAVE_ORIGIN],
    seed,
    edits: game.world.edits(),
    inventory: game.inventory.toJSON(),
    player: { ...game.player.pos },
    order: game.inventory.order(),
    savedAt: now,
    flags: { ledToVillage: flags.ledToVillage },
  };
  if (flags.fernSeeds === true) data.flags.fernSeeds = true;
  if (flags.hints && flags.hints.length > 0) data.flags.hints = [...flags.hints];
  if (flags.cavesSeen === true) data.flags.cavesSeen = true;
  if (flags.ruinFound === true) data.flags.ruinFound = true;
  // Only written when there is something, so a block-only bag with no plants saves what step 1 saved (plus savedAt).
  if (itemOrder.length > 0) {
    data.items = items;
    data.itemOrder = itemOrder;
  }
  if (farm.crops.length > 0) data.crops = farm.crops.map(c => [c.x, c.y, c.z, c.p]);
  if (farm.trees.length > 0) data.trees = farm.trees.map(t => [t.x, t.y, t.z, t.stage, t.p]);
  if (animals && animals.length > 0) data.animals = animals.map(a => [...a] as SavedAnimalTuple);
  if (wizard) {
    const w = wizardState(cleanWizard(wizard));
    if (!sameWizard(w, defaultWizard())) data.wizard = toSaved(w);
  }
  if (grumps) {
    if (grumps.grumps.length > 0) data.grumps = grumps.grumps.map(e => [...e] as SavedGrump);
    if (grumps.friends.length > 0) data.friends = grumps.friends.map(e => [...e] as SavedFriend);
    if (!isDefaultStats(grumps.stats)) data.grumpStats = [...grumps.stats] as SavedGrumpStats;
  }
  const kept = cleanFriendship(friendship);
  if (kept) data.friendship = kept;
  return data;
}

/** Carries everything over untouched: same seed, edits (the v1 world is the corner of the v2 one), bag. */
export function migrateV1(v1: SaveDataV1): SaveDataV2 {
  const data: SaveDataV2 = {
    version: 2,
    gen: 1,
    seed: v1.seed,
    edits: v1.edits.map(edit => [...edit] as [number, number, number, number]),
    inventory: { ...v1.inventory },
    player: { ...v1.player },
    flags: { ledToVillage: false },
  };
  if (v1.order) data.order = [...v1.order];
  return data;
}

/**
 * The one shift of an old save into the big world: +ORIGIN (48) on every coordinate, once. Pure
 * (never mutates its input, shares no arrays with it). Shifts edits, the player, crops and trees
 * (indices 0..2) and animals (indices 1..3, fractions kept); copies everything else unchanged.
 */
export function shiftV2(v2: SaveDataV2): SaveData {
  const [ox, oy, oz] = SAVE_ORIGIN;
  const data: SaveData = {
    version: 3,
    gen: v2.gen,
    origin: [...SAVE_ORIGIN],
    migratedFrom: 2,
    seed: v2.seed,
    edits: v2.edits.map(([x, y, z, id]) => [x + ox, y + oy, z + oz, id] as [number, number, number, number]),
    inventory: { ...v2.inventory },
    player: { x: v2.player.x + ox, y: v2.player.y + oy, z: v2.player.z + oz },
    flags: structuredClone(v2.flags),
  };
  if (v2.order !== undefined) data.order = [...v2.order];
  if (v2.items !== undefined) data.items = { ...v2.items };
  if (v2.itemOrder !== undefined) data.itemOrder = [...v2.itemOrder];
  if (v2.savedAt !== undefined) data.savedAt = v2.savedAt;
  if (v2.crops !== undefined) data.crops = v2.crops.map(([x, y, z, p]) => [x + ox, y + oy, z + oz, p] as [number, number, number, number]);
  if (v2.trees !== undefined) {
    data.trees = v2.trees.map(([x, y, z, stage, p]) => [x + ox, y + oy, z + oz, stage, p] as [number, number, number, number, number]);
  }
  if (v2.animals !== undefined) {
    data.animals = v2.animals.map(([k, x, y, z, gift, v]) => [k, x + ox, y + oy, z + oz, gift, v] as SavedAnimalTuple);
  }
  // The wizard's gift, visit, lead, puzzle counters and hints: no coordinates, copied as they are.
  if (v2.wizard !== undefined) data.wizard = structuredClone(v2.wizard);
  return data;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isBlockId(value: unknown): value is BlockId {
  return typeof value === 'number' && Number.isInteger(value) && Object.hasOwn(BLOCKS, value);
}

/** The top-level fields are the right kind of thing. Individual edits are checked (and skipped) separately. */
export function validShape(value: Record<string, unknown>): boolean {
  if (!Number.isSafeInteger(value.seed) || !Array.isArray(value.edits) || !isRecord(value.player)) return false;
  const { x, y, z } = value.player;
  return [x, y, z].every(n => typeof n === 'number' && Number.isFinite(n));
}

export function validEdit(edit: unknown, size: { x: number; y: number; z: number }): edit is [number, number, number, number] {
  return Array.isArray(edit) && edit.length === 4
    && [size.x, size.y, size.z].every((n, axis) => Number.isInteger(edit[axis]) && edit[axis] >= 0 && edit[axis] < n)
    && isBlockId(edit[3]);
}

/**
 * Items are cleaned entry by entry: an unknown id or a bad count is dropped on its own, so one bad
 * entry never costs the rest of the bag, the blocks or the world. Anything that is not a list or a
 * record is ignored.
 */
function cleanItems(items: unknown, itemOrder: unknown): Pick<SaveDataV2, 'items' | 'itemOrder'> {
  const kept: Record<number, number> = {};
  if (isRecord(items)) {
    for (const [key, n] of Object.entries(items)) {
      const id = Number(key);
      if (String(id) === key && isItemId(id) && typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_STACK) kept[id] = n;
    }
  }
  const order: number[] = [];
  if (Array.isArray(itemOrder)) {
    for (const id of itemOrder) {
      if (typeof id === 'number' && isItemId(id) && !order.includes(id)) order.push(id);
    }
  }
  for (const key of Object.keys(kept)) if (!order.includes(Number(key))) order.push(Number(key));
  return order.length === 0 ? {} : { items: kept, itemOrder: order };
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isFinite_ = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const inBox = (v: unknown[], size: { x: number; y: number; z: number }): boolean =>
  isInt(v[0]) && isInt(v[1]) && isInt(v[2]) && v[0] >= 0 && v[0] < size.x && v[1] >= 0 && v[1] < size.y && v[2] >= 0 && v[2] < size.z;

/**
 * Crop, tree and animal lists are cleaned entry by entry: a bad entry, a duplicate cell or anything
 * past the cap is dropped on its own. A list of the wrong type is dropped as a whole; nothing here
 * can ever reject the save or cost him his world.
 */
export type Box = { readonly x: number; readonly y: number; readonly z: number };

export function cleanFarm(parsed: Record<string, unknown>, box: Box): Pick<SaveDataV2, 'crops' | 'trees' | 'animals' | 'savedAt'> {
  const out: Pick<SaveDataV2, 'crops' | 'trees' | 'animals' | 'savedAt'> = {};
  if (isFinite_(parsed.savedAt) && parsed.savedAt > 0) out.savedAt = parsed.savedAt;
  const seen = new Set<string>();
  const first = <T>(list: unknown, take: (e: unknown[]) => T | null): T[] => {
    const kept: T[] = [];
    if (!Array.isArray(list)) return kept;
    for (const e of list) {
      if (kept.length >= MAX_FARM_RECORDS) break;
      if (!Array.isArray(e)) continue;
      const v = take(e);
      if (v) kept.push(v);
    }
    return kept;
  };
  const crops = first(parsed.crops, e => {
    if (e.length !== 4 || !inBox(e, box) || !isFinite_(e[3])) return null;
    const key = `c${e[0]},${e[1]},${e[2]}`;
    if (seen.has(key)) return null;
    seen.add(key);
    return [e[0], e[1], e[2], Math.min(Math.max(0, e[3]), STAGE_MS - 1)] as [number, number, number, number];
  });
  if (crops.length > 0) out.crops = crops;
  const trees = first(parsed.trees, e => {
    if (e.length !== 5 || !inBox(e, box) || !isInt(e[3]) || e[3] < 0 || e[3] > 3 || !isFinite_(e[4])) return null;
    const key = `t${e[0]},${e[1]},${e[2]}`;
    if (seen.has(key)) return null;
    seen.add(key);
    const len = e[3] >= 3 ? 1 : TREE_STAGE_MS[e[3]];
    return [e[0], e[1], e[2], e[3], e[3] >= 3 ? 0 : Math.min(Math.max(0, e[4]), len - 1)] as [number, number, number, number, number];
  });
  if (trees.length > 0) out.trees = trees;
  const animals = first(parsed.animals, e => {
    if (e.length !== 6 || !isInt(e[0]) || e[0] < 0 || e[0] > 3) return null;
    if (![e[1], e[2], e[3]].every(isFinite_) || !isFinite_(e[4]) || !isInt(e[5]) || e[5] < 0) return null;
    const n = e as number[];
    if (n[1] < 0 || n[1] >= box.x || n[2] < 0 || n[2] >= box.y || n[3] < 0 || n[3] >= box.z) return null;
    // Two animals never share a cell, so the cell (not the rounded spot) is the identity.
    const key = `a${Math.floor(n[1])},${Math.floor(n[2])},${Math.floor(n[3])}`;
    if (seen.has(key)) return null;
    seen.add(key);
    return [n[0], n[1], n[2], n[3], Math.max(0, n[4]), n[5]] as SavedAnimalTuple;
  });
  if (animals.length > 0) out.animals = animals;
  return out;
}

function cleanFlags(flags: Record<string, unknown>): SaveFlags {
  const out: SaveFlags = { ledToVillage: flags.ledToVillage === true };
  if (flags.fernSeeds === true) out.fernSeeds = true;
  if (flags.cavesSeen === true) out.cavesSeen = true;
  if (flags.ruinFound === true) out.ruinFound = true;
  if (Array.isArray(flags.hints)) {
    const hints = flags.hints.filter((h, i, all): h is string => typeof h === 'string' && HINT_NAMES.includes(h) && all.indexOf(h) === i);
    if (hints.length > 0) out.hints = hints;
  }
  return out;
}

const defaultWizard = (): WizardState => ({ gift: false, met: false, led: false, solved: 0, clean: 0, bought: 0, hints: [] });

/**
 * Cleans the wizard object field by field: a field of the wrong type is dropped on its own (it
 * means its default), counts are clamped to 0..WIZARD_COUNT_MAX, `clean` never exceeds a valid
 * `solved`, and only known hint names are kept (once each). Anything that is not an object is
 * dropped whole. Nothing here can ever reject the save.
 */
function cleanWizard(value: unknown, starGames = true): SavedWizardV3 | undefined {
  if (!isRecord(value)) return undefined;
  const out: SavedWizardV3 = {};
  for (const key of ['gift', 'met', 'led'] as const) if (typeof value[key] === 'boolean') out[key] = value[key];
  const count = (v: unknown): number | undefined => (isInt(v) ? Math.min(WIZARD_COUNT_MAX, Math.max(0, v)) : undefined);
  for (const key of ['solved', 'clean', 'bought'] as const) {
    const n = count(value[key]);
    if (n !== undefined) out[key] = n;
  }
  if (out.clean !== undefined && out.solved !== undefined) out.clean = Math.min(out.clean, out.solved);
  if (Array.isArray(value.hints)) {
    const hints = value.hints.filter((h, i, all): h is string => typeof h === 'string' && WIZARD_HINT_NAMES.includes(h) && all.indexOf(h) === i);
    if (hints.length > 0) out.hints = hints;
  }
  if (!starGames) return out;
  const star = cleanTrack(value.star, count);
  if (star) out.star = star;
  const starBlocks = cleanPrizes(value.starBlocks, STAR_BLOCKS, count);
  if (starBlocks) out.starBlocks = starBlocks;
  const dino = cleanTrack(value.dino, count);
  if (dino) out.dino = dino;
  const bones = count(value.bones);
  if (bones) out.bones = Math.min(BONES_MAX, bones);
  const dinoBlocks = cleanPrizes(value.dinoBlocks, DINO_BLOCKS, count);
  if (dinoBlocks) out.dinoBlocks = dinoBlocks;
  return out;
}

type Count = (v: unknown) => number | undefined;

/** A later track's counters; absent when damaged or nothing has been solved. */
function cleanTrack(value: unknown, count: Count): { clean: number; solved: number } | undefined {
  if (!isRecord(value)) return undefined;
  const clean = count(value.clean) ?? 0;
  const solved = Math.max(clean, count(value.solved) ?? 0);
  return solved > 0 ? { clean, solved } : undefined;
}

/** Lifetime prizes, known blocks only; absent when there are none. */
function cleanPrizes(value: unknown, ids: readonly number[], count: Count): Record<number, number> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<number, number> = {};
  for (const id of ids) {
    const n = count(value[id]);
    if (n) out[id] = n;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The full state from a cleaned (partial) saved object. A dropped `solved` is never less than the clean solves kept. */
function wizardState(saved: SavedWizardV3 | undefined): WizardState {
  const w = defaultWizard();
  if (!saved) return w;
  w.gift = saved.gift ?? false;
  w.met = saved.met ?? false;
  w.led = saved.led ?? false;
  w.clean = saved.clean ?? 0;
  w.solved = Math.max(saved.solved ?? 0, w.clean);
  w.bought = saved.bought ?? 0;
  w.hints = [...(saved.hints ?? [])];
  if (saved.star) w.star = { ...saved.star };
  if (saved.starBlocks) w.starBlocks = { ...saved.starBlocks };
  if (saved.dino) w.dino = { ...saved.dino };
  if (saved.bones) w.bones = saved.bones;
  if (saved.dinoBlocks) w.dinoBlocks = { ...saved.dinoBlocks };
  return w;
}

const sameWizard = (a: WizardState, b: WizardState): boolean => JSON.stringify(toSaved(a)) === JSON.stringify(toSaved(b));

function toSaved(w: WizardState): SavedWizardV3 {
  const out: SavedWizardV3 = { gift: w.gift, met: w.met, led: w.led, solved: w.solved, clean: w.clean, bought: w.bought };
  if (w.hints.length > 0) out.hints = [...w.hints];
  if (w.star) out.star = { ...w.star };
  if (w.starBlocks) out.starBlocks = { ...w.starBlocks };
  if (w.dino) out.dino = { ...w.dino };
  if (w.bones) out.bones = w.bones;
  if (w.dinoBlocks) out.dinoBlocks = { ...w.dinoBlocks };
  return out;
}

/** The stored wizard fields with Professor Fossil's progress brought up to date: all that a win on the islands adds, never lowered. */
export function withDinoProgress(saved: SavedWizardV3 | undefined, live: WizardState): SavedWizardV3 | undefined {
  const { dino, bones, dinoBlocks } = mergeWizard(wizardState(cleanWizard(live)), wizardState(cleanWizard(saved)));
  if (!dino && !bones && !dinoBlocks) return saved;
  return { ...saved, ...(dino && { dino }), ...(bones && { bones }), ...(dinoBlocks && { dinoBlocks }) };
}

/**
 * What a write keeps when a save is already stored: a true flag stays true, a counter never goes
 * down (so the puzzle level never drops, even from a stale tab) and stored hints are kept.
 */
/**
 * The flags never go down: a true flag stays true and a hint once told stays told, whatever an
 * older page or a later write holds (the same rule as the wizard's fields). Optional fields only
 * appear when true or non-empty.
 */
function mergeFlags(next: SaveFlags, prev: SaveFlags): SaveFlags {
  const out: SaveFlags = { ledToVillage: next.ledToVillage || prev.ledToVillage };
  if (next.fernSeeds || prev.fernSeeds) out.fernSeeds = true;
  const hints = [...(next.hints ?? []), ...(prev.hints ?? []).filter(h => !(next.hints ?? []).includes(h))];
  if (hints.length > 0) out.hints = hints;
  if (next.cavesSeen || prev.cavesSeen) out.cavesSeen = true;
  if (next.ruinFound || prev.ruinFound) out.ruinFound = true;
  return out;
}

function mergeWizard(next: WizardState, prev: WizardState): WizardState {
  const merged: WizardState = {
    gift: next.gift || prev.gift,
    met: next.met || prev.met,
    led: next.led || prev.led,
    solved: Math.max(next.solved, prev.solved),
    clean: Math.max(next.clean, prev.clean),
    bought: Math.max(next.bought, prev.bought),
    hints: [...next.hints, ...prev.hints.filter(h => !next.hints.includes(h))],
  };
  for (const key of ['star', 'dino'] as const) {
    if (next[key] || prev[key]) merged[key] = {
      solved: Math.max(next[key]?.solved ?? 0, prev[key]?.solved ?? 0),
      clean: Math.max(next[key]?.clean ?? 0, prev[key]?.clean ?? 0),
    };
  }
  const bones = Math.max(next.bones ?? 0, prev.bones ?? 0);
  if (bones > 0) merged.bones = bones;
  const starBlocks = mergePrizes(STAR_BLOCKS, next.starBlocks, prev.starBlocks);
  if (starBlocks) merged.starBlocks = starBlocks;
  const dinoBlocks = mergePrizes(DINO_BLOCKS, next.dinoBlocks, prev.dinoBlocks);
  if (dinoBlocks) merged.dinoBlocks = dinoBlocks;
  return merged;
}

/** The larger lifetime count of each prize. */
function mergePrizes(ids: readonly number[], a: Record<number, number> = {}, b: Record<number, number> = {}): Record<number, number> | undefined {
  const out: Record<number, number> = {};
  for (const id of ids) {
    const n = Math.max(a[id] ?? 0, b[id] ?? 0);
    if (n > 0) out[id] = n;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * The block bag, cleaned entry by entry: an unknown block (from a newer build, say) or a bad count is
 * dropped on its own and an over-full stack is cut to a full one, so one bad entry never costs him the
 * rest of his bag. `dropped` counts what changed; it makes storeSave keep a copy before replacing it.
 */
function cleanInventory(inv: unknown): { kept: Record<number, number>; dropped: number } {
  const kept: Record<number, number> = {};
  if (!isRecord(inv)) return { kept, dropped: inv === undefined ? 0 : 1 };
  let dropped = 0;
  for (const [key, count] of Object.entries(inv)) {
    const id = Number(key);
    if (String(id) !== key || !isCarriable(id) || typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
      dropped++;
      continue;
    }
    if (count > MAX_STACK) dropped++;
    kept[id] = Math.min(MAX_STACK, count);
  }
  return { kept, dropped };
}

/** Item kinds in the raw save that cleanItems did not keep as they were. */
function droppedItems(items: unknown, kept: Record<number, number> = {}): number {
  if (items === undefined) return 0;
  if (!isRecord(items)) return 1;
  return Object.entries(items).filter(([key, n]) => n !== 0 && kept[Number(key)] !== n).length;
}

/**
 * Accepts v1 and v2 (validated in their own box, then migrated and shifted into the big world) and
 * v3; always returns v3. Anything else (corrupt, older than 1, newer than 3) is null, so the game
 * starts fresh instead of crashing. A bad inventory does NOT make the save corrupt: the builds and
 * every good stack are kept.
 */
export function parseSave(raw: string | null): SaveData | null {
  return inspectSave(raw)?.data ?? null;
}

/** The box a save's own coordinates must lie in, by version. */
const BOX_OF: Record<1 | 2 | 3, Box> = { 1: LEGACY_WORLD, 2: V2_WORLD, 3: WORLD };

/**
 * Like parseSave, and also says how many individual edits and bag entries were skipped as invalid (out
 * of range or an unknown block) and which version the payload was. Every entry is checked against the box of
 * the save's OWN version first (v1 48/16/48, v2 96/20/96, v3 192/68/192), bad entries are skipped one
 * by one, and only then is an old save shifted (once, by shiftV2). Valid edits are always kept: one
 * bad entry never costs him the rest of his world. Structural problems (not JSON, wrong version,
 * bad seed, edits or player) still reject the whole save. `only` limits the versions accepted.
 */
export function inspectSave(
  raw: string | null, only: ReadonlyArray<1 | 2 | 3> = [1, 2, 3],
): { data: SaveData; skipped: number; bagSkipped: number; from: 1 | 2 | 3 } | null {
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return null;
    const version = parsed.version;
    if (version !== 1 && version !== 2 && version !== 3) return null;
    if (!only.includes(version)) return null;
    if (!validShape(parsed)) return null;
    if (version !== 1 && (!Number.isSafeInteger(parsed.gen) || (parsed.gen as number) < 1)) return null;
    const box = BOX_OF[version];
    const edits = parsed.edits as unknown[];
    const kept = edits.filter((e): e is [number, number, number, number] => validEdit(e, box))
      .map(e => [e[0], e[1], e[2], e[3]] as [number, number, number, number]);
    const bag = cleanInventory(parsed.inventory);
    const bagItems = cleanItems(parsed.items, parsed.itemOrder);
    const bagSkipped = bag.dropped + droppedItems(parsed.items, bagItems.items);
    const skipped = edits.length - kept.length + bagSkipped;
    const player = parsed.player as { x: number; y: number; z: number };

    // Everything below is checked in the save's own box, field by field.
    const own: SaveDataV2 = {
      version: 2,
      gen: version === 1 ? 1 : parsed.gen as number,
      seed: parsed.seed as number,
      edits: kept,
      inventory: bag.kept,
      player: { x: player.x, y: player.y, z: player.z },
      flags: version === 1 ? { ledToVillage: false } : cleanFlags(isRecord(parsed.flags) ? parsed.flags : {}),
    };
    if (Array.isArray(parsed.order)) {
      // Entry by entry, so one unknown block does not shuffle his whole bar.
      const order = parsed.order.filter((id, i, all): id is number => all.indexOf(id) === i && Inventory.validOrder([id]));
      if (order.length > 0 || parsed.order.length === 0) own.order = order;
    }
    Object.assign(own, bagItems);
    if (version !== 1) Object.assign(own, cleanFarm(parsed, box));
    // The wizard's fields hold no coordinates. Star games only appear in v3.
    if (version !== 1) {
      const wizard = cleanWizard(parsed.wizard, version === 3);
      if (wizard) own.wizard = wizard;
    }

    if (version !== 3) {
      const data = shiftV2(own);
      data.migratedFrom = version;
      return { data, skipped, bagSkipped, from: version };
    }
    const origin = parsed.origin;
    if (!(Array.isArray(origin) && origin.length === 3 && origin.every((n, i) => n === SAVE_ORIGIN[i]))) {
      // Informational only: a v3 save is in world coordinates and is never shifted.
      console.warn('blockpals: a v3 save with an unexpected origin', origin, 'loads unshifted');
    }
    const { version: _v2, ...rest } = own;
    const data: SaveData = { version: 3, ...rest, origin: [...SAVE_ORIGIN] };
    if (parsed.migratedFrom === 1 || parsed.migratedFrom === 2) data.migratedFrom = parsed.migratedFrom;
    // The grumps step only ever wrote v3 saves, so only a v3 save may carry its fields.
    Object.assign(data, cleanGrumpFields(parsed));
    const friendship = cleanFriendship(parsed.friendship);
    if (friendship) data.friendship = friendship;
    return { data, skipped, bagSkipped, from: 3 };
  } catch {
    return null;
  }
}

export interface Applied {
  world: World;
  inventory: Inventory;
  spawn: { x: number; y: number; z: number };
  village: VillageLayout;
  tower: TowerInfo;
  towerRoute: Cell[];
  /** The tower's hilltop, world coordinates. */
  towerPad: Rect;
  /** The caves as generated (his edits replayed on top: an opened chest stays open). */
  caves: CaveLayout;
  flags: SaveFlags;
  items: Record<number, number>;
  /** Plant timers to hand to Farm.restore after the edits are in. */
  farm: { crops: CropRec[]; trees: TreeRec[] };
  animals: SavedAnimalTuple[];
  /** The wizard's state, defaults when the save has none (cleaned again here, so any object handed in is safe). */
  wizard: WizardState;
  /** Grumps, friends and the spawner's numbers, defaults when the save has none. Restored as saved, never counted down. */
  grumps: SavedGrumps;
  /** Friendship, empty when the save has none. */
  friendship: FriendState;
  /** Time to grow while the game was closed: never negative, never more than 8 hours. */
  offlineMs: number;
}

/**
 * `generated` is the freshly generated world for `data.seed` when the caller already made it (the
 * generation worker at boot); it must be untouched (no edits). Without it the world is generated here.
 */
export function applySave(data: SaveData, now: number = Date.now(), generated?: GeneratedWorld): Applied {
  // Stamps first, then his edits: whatever he built or dug always wins over generated houses and paths.
  const fresh = generated && generated.world.edits().length === 0 ? generated : generateWorld(data.seed);
  const { world, spawn, village, tower, towerRoute, towerPad, caves } = fresh;
  for (const [x, y, z, id] of data.edits) world.replayEdit(x, y, z, id);
  // Replayed edits must remain in every later save, even while the world is clean.
  world.markClean();
  const { x, y, z } = data.player;
  // Never put him back under a roof: a saved spot inside any house or the tower means spawn instead.
  const inHouse = [...village.houses.map(h => h.rect), tower.rect].some(r => x >= r.x0 && x < r.x1 + 1 && z >= r.z0 && z < r.z1 + 1);
  // Every body is checked against the REAL replayed world (review finding 5): the spawn, Orlo's
  // spot and each villager's spot are lifted out of any block he placed there (or off a dug-out
  // void). His edits still win; only where the body stands moves. Animals are checked by
  // Herd.restore, Pip by settleCell in main.ts.
  const settle = (c: Cell): Cell => settleCell(world, c);
  const at = (p: { x: number; y: number; z: number }): Cell => [Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)];
  const lifted = (p: { x: number; y: number; z: number }): { x: number; y: number; z: number } => {
    const [cx, cy, cz] = settle(at(p));
    return { x: cx + (p.x - Math.floor(p.x)), y: cy, z: cz + (p.z - Math.floor(p.z)) };
  };
  const safeSpawn = lifted(spawn);
  const settledVillage: VillageLayout = { ...village, houses: village.houses.map(h => ({ ...h, npcSpot: settle(h.npcSpot) })) };
  const settledTower: TowerInfo = { ...tower, wizardSpot: settle(tower.wizardSpot) };
  return {
    world,
    inventory: Inventory.fromJSON(data.inventory, data.order, data.items, data.itemOrder),
    spawn: !inHouse && isStandable(world, at(data.player)) ? { ...data.player } : safeSpawn,
    village: settledVillage,
    tower: settledTower,
    towerRoute,
    towerPad,
    caves,
    flags: cleanFlags(data.flags as unknown as Record<string, unknown>),
    items: { ...(data.items ?? {}) },
    farm: {
      crops: (data.crops ?? []).map(([cx, cy, cz, p]) => ({ x: cx, y: cy, z: cz, p })),
      trees: (data.trees ?? []).map(([tx, ty, tz, stage, p]) => ({ x: tx, y: ty, z: tz, stage: stage as TreeRec['stage'], p })),
    },
    animals: (data.animals ?? []).map(a => [...a] as SavedAnimalTuple),
    wizard: wizardState(cleanWizard(data.wizard)),
    grumps: grumpsOf(cleanGrumpFields(data as unknown as Record<string, unknown>)),
    friendship: friendState(data.friendship),
    // No savedAt (an older save): nothing extra grows. A future savedAt or a backwards clock gives 0.
    offlineMs: isFinite_(data.savedAt) ? new GrowthClock(data.savedAt).step(now) : 0,
  };
}

type RawRead = { ok: true; raw: string | null } | { ok: false };

/** A read that throws is NOT the same as "no save": never treat it as absent. */
export function readKey(storage: Storage, key: string): RawRead {
  try { return { ok: true, raw: storage.getItem(key) }; } catch { return { ok: false }; }
}

/**
 * What this page load knows about the storage, per Storage object.
 *  - ok: the game started from what the storage held (or the storage was truly empty).
 *  - unreadable: a key could not be READ at start. The game runs from a fresh world in memory and
 *    writes nothing until the storage can be read again and is found empty.
 *  - conflict: the storage turned out to hold a save the running game did not start from. Never overwritten.
 * `pendingMigration` stays true until the migrated v2 save has actually been written.
 */
interface Session {
  mode: 'ok' | 'unreadable' | 'conflict';
  pendingMigration: boolean;
  grumpStats?: SavedGrumpStats | null;
  /** Last inventory/layout of each prize group (PRIZES order) that this tab has actually seen in its own game. */
  prizeSnapshots?: string[];
}
const sessions = new WeakMap<Storage, Session>();
const sessionOf = (storage: Storage): Session => {
  let s = sessions.get(storage);
  if (!s) { s = { mode: 'ok', pendingMigration: false }; sessions.set(storage, s); }
  return s;
};

/** True while a migrated save still has to reach the v3 key (a failed or refused write). */
export function hasPendingMigration(storage: Storage | null): boolean {
  return storage !== null && (sessions.get(storage)?.pendingMigration ?? false);
}

/** Keys that hold a copy of a damaged v3 payload: the first is the original, then three spares. */
const BAD_SLOTS = spares(BAD_V3_KEY);

/**
 * Makes sure `raw` is kept under a bad-copy key before anything replaces it. True when a slot
 * already holds exactly this payload or a free slot took it. An occupied slot is never overwritten.
 */
export function preserveBad(storage: Storage, raw: string, slots: readonly string[] = BAD_SLOTS): boolean {
  for (const key of slots) {
    const cur = readKey(storage, key);
    if (!cur.ok) return false;
    if (cur.raw === raw) return true;
    if (cur.raw !== null) continue;
    try {
      storage.setItem(key, raw);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/** The blocks only puzzles give, one group per wizard. Each is protected from stale tabs on its own. */
const PRIZES = [
  { ids: STAR_BLOCKS as readonly number[], counter: 'starBlocks' },
  { ids: DINO_BLOCKS as readonly number[], counter: 'dinoBlocks' },
] as const;
export const PRIZE_BLOCK_IDS: readonly number[] = PRIZES.flatMap(p => p.ids);
export const isPrizeBlock = (id: number): boolean => PRIZE_BLOCK_IDS.includes(id);

const placedOf = (data: SaveData, ids: readonly number[]): SaveData['edits'] => data.edits.filter(e => ids.includes(e[3]));
const cellOf = ([x, y, z]: SaveData['edits'][number]): string => `${x},${y},${z}`;

function prizeSnapshots(data: SaveData): string[] {
  return PRIZES.map(({ ids, counter }) =>
    JSON.stringify([ids.map(id => data.inventory[id] ?? 0), placedOf(data, ids), data.wizard?.[counter] ?? {}]));
}

type PrizeChange = Partial<Record<number, number>>;

/** The ids of every prize group for which this tab is behind the stored save (or a prize has left the sky). */
function behindPrizes(seen: string[] | undefined, next: SaveData, prev: SaveData, skyChange?: PrizeChange): number[] {
  const local = prizeSnapshots(next);
  const stored = prizeSnapshots(prev);
  return PRIZES.flatMap(({ ids, counter }, i) => {
    const countersBehind = ids.some(id => (next.wizard?.[counter]?.[id] ?? 0) < (prev.wizard?.[counter]?.[id] ?? 0));
    const stale = (seen?.[i] !== stored[i] && local[i] !== stored[i]) || countersBehind;
    const leftSky = skyChange !== undefined && ids.some(id => (skyChange[id] ?? 0) < 0);
    const anything = leftSky || placedOf(prev, ids).length > 0 || ids.some(id => prev.inventory[id]! > 0);
    return (stale || leftSky) && anything ? [...ids] : [];
  });
}

/** A stale tab keeps the stored prize layout and preserves the larger total of each prize in `ids`. */
function keepPrizeBlocks(
  next: SaveData, prev: SaveData, ids: readonly number[], skyChange: PrizeChange = {},
): Pick<SaveData, 'inventory' | 'edits' | 'order'> {
  const kept = placedOf(prev, ids);
  const cells = new Set(kept.map(cellOf));
  const local = placedOf(next, ids);
  const edits = [...next.edits.filter(e => !ids.includes(e[3]) && !cells.has(cellOf(e))), ...kept];
  const inventory = { ...next.inventory };
  const known = next.order ?? Object.keys(next.inventory).map(Number);
  const order = [...new Set([...known, ...(prev.order ?? []).filter(id => ids.includes(id))])];
  const hold = (id: number, n: number): void => {
    if (n <= 0) { delete inventory[id]; return; }
    inventory[id] = Math.min(MAX_STACK, n);
    if (!order.includes(id)) order.push(id);
  };
  for (const id of ids) {
    // Signed change in the sky's prize blocks since the stored sky was written: one placed there left the bag (positive),
    // one dug out came back to it (negative), so the stored bag is brought to what it would be without that change.
    const stored = Math.min(MAX_STACK, Math.max(0, (prev.inventory[id] ?? 0) - (skyChange[id] ?? 0)));
    const localTotal = (next.inventory[id] ?? 0) + local.filter(e => e[3] === id).length;
    hold(id, Math.max(stored, localTotal - kept.filter(e => e[3] === id).length));
  }
  // A prize of the other group standing where a kept one goes back returns to the bag, never vanishes.
  for (const e of next.edits) if (!ids.includes(e[3]) && isPrizeBlock(e[3]) && cells.has(cellOf(e))) hold(e[3], (inventory[e[3]] ?? 0) + 1);
  return { inventory, edits, order };
}

/**
 * A present given in another tab is not in a stale tab's bag: it is put back, so a present is never
 * un-given. (Worked out from this tab's bag each time, so writing twice never gives it twice.)
 */
function keepPresents(next: SaveData, mine: Friendship | undefined, theirs: Friendship | undefined): Partial<SaveData> {
  const owed = FOLK.filter(who => theirs?.gifts?.[who] && !mine?.gifts?.[who]);
  if (owed.length === 0) return {};
  const bag = Inventory.fromJSON(next.inventory, next.order, next.items, next.itemOrder);
  for (const who of owed) bag.add(PRESENTS[who].id, PRESENTS[who].n);
  const out: Partial<SaveData> = { inventory: bag.toJSON(), order: bag.order() };
  if (bag.itemOrder().length > 0) { out.items = bag.itemsToJSON(); out.itemOrder = bag.itemOrder(); }
  return out;
}

/**
 * Writes v3 to its own key. Never touches the v1 or v2 key. It refuses (returns false, writes
 * nothing) when: a save from a newer build (version above 3) is stored; the stored v3 cannot be
 * read; this page started without being able to read the storage and the storage now holds a save
 * (v3, v2 or v1); or the stored v3 is damaged (unreadable JSON, not a version 3 save, or skipped
 * edits) and a copy of it cannot first be kept under a `blockpals.save.v3.bad` key. A higher stored
 * `gen` is never lowered, and neither is anything the wizard fields record (a true flag, a
 * counter, a hint). Friends and grump progress are also merged with the stored v3 save.
 */
// Keep the read, merge and write synchronous so forced saves can use the current stored progress.
/**
 * `opts.skyPrizes` is for the sky save only (skySave.ts): per prize block (Star and dinosaur), the SIGNED change in how many sit in the sky
 * since the stored sky was written (placed there: positive; dug out: negative). The merge subtracts it from the stored
 * bag, and also runs whenever a prize left the sky, even if the stored bag holds none, so a prize is never lost between
 * two tabs. In that mode the merge leaves `edits` alone (the sky never changes the home edits).
 */
export function storeSave(storage: Storage | null, data: SaveData, opts?: { skyPrizes: PrizeChange }): boolean {
  if (!storage) return false;
  try {
    const session = sessionOf(storage);
    const existing = readKey(storage, SAVE_KEY);
    if (!existing.ok) return false;
    if (session.mode === 'conflict') return false;
    if (session.mode === 'unreadable') {
      // Started blind: only write if the storage is now readable AND truly empty.
      const v2 = readKey(storage, V2_SAVE_KEY);
      const v1 = readKey(storage, LEGACY_SAVE_KEY);
      if (!v2.ok || !v1.ok) return false;
      if (existing.raw !== null || v2.raw !== null || v1.raw !== null) { session.mode = 'conflict'; return false; }
      session.mode = 'ok';
    }
    let gen: number = data.gen;
    let wizard = data.wizard;
    let flags = data.flags;
    let grumpProgress: Pick<SaveData, 'friends' | 'grumpStats'> = {};
    let prizeFields: Partial<Pick<SaveData, 'inventory' | 'edits' | 'order'>> = {};
    let friendship = data.friendship;
    let presents: ReturnType<typeof keepPresents> = {};
    const localSnapshots = prizeSnapshots(data);
    if (existing.raw !== null) {
      const stored = parseExisting(existing.raw);
      if (stored && typeof stored.version === 'number' && stored.version > 3) return false;
      const checked = inspectSave(existing.raw, [3]);
      // Lost builds must be copied first. A few dropped bag entries are copied too when there is room, but
      // never stop him saving: refusing then would cost him all his new play.
      if ((!checked || checked.skipped > 0) && !preserveBad(storage, existing.raw)
        && (!checked || checked.skipped > checked.bagSkipped)) return false;
      if (stored && stored.version === 3 && Number.isSafeInteger(stored.gen)) gen = Math.max(gen, stored.gen as number);
      if (checked) {
        flags = mergeFlags(cleanFlags(data.flags as unknown as Record<string, unknown>), checked.data.flags);
        const storedStats = checked.data.grumpStats;
        const clockIsCurrent = storedStats
          ? session.grumpStats?.every((n, i) => n === storedStats[i]) === true
          : session.grumpStats === null;
        grumpProgress = mergeGrumpProgress(data, checked.data, clockIsCurrent);
        const behind = behindPrizes(session.prizeSnapshots, data, checked.data, opts?.skyPrizes);
        if (behind.length > 0) {
          prizeFields = keepPrizeBlocks(data, checked.data, behind, opts?.skyPrizes);
          if (opts) delete prizeFields.edits;
        }
        friendship = mergeFriendship(data.friendship, checked.data.friendship);
        presents = keepPresents({ ...data, ...prizeFields }, data.friendship, checked.data.friendship);
      }
      if (checked?.data.wizard) {
        const merged = mergeWizard(wizardState(cleanWizard(data.wizard)), wizardState(checked.data.wizard));
        if (!sameWizard(merged, defaultWizard())) wizard = toSaved(merged);
      }
    }
    const out: SaveData = { ...data, ...grumpProgress, ...prizeFields, ...presents, gen, flags };
    if (friendship) out.friendship = friendship;
    if (wizard) out.wizard = wizard; else delete out.wizard;
    storage.setItem(SAVE_KEY, JSON.stringify(out));
    session.prizeSnapshots = localSnapshots;
    session.grumpStats = data.grumpStats ? [...data.grumpStats] : null;
    session.pendingMigration = false;
    return true;
  } catch {
    return false;
  }
}

function parseExisting(raw: string | null): Record<string, unknown> | null {
  if (raw === null) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Copies a raw old payload once. An existing backup is never overwritten; failure is harmless.
 * The one documented exception to "the old keys are never written" (review ruling #4): the
 * additive `.v2.backup` / `.v1.backup` copies are created once during a migration. The v1 and v2
 * MAIN keys themselves are never written or removed.
 */
function backupOnce(storage: Storage, key: string, raw: string): void {
  try {
    if (storage.getItem(key) === null) storage.setItem(key, raw);
  } catch { /* full or blocked storage: the old key itself is untouched anyway */ }
}

/**
 * Reads v3 first (valid edits are kept even if some entries are damaged; a damaged v3 is copied to
 * a `.bad` key, and is only ever replaced once that copy exists). Only when the v3 key is ABSENT does
 * it migrate an older save: a present-but-unusable v3 means a fresh world in memory. With no v3, migrates the
 * v2 save: the raw v2 payload is backed up (first time only), checked in the 96 box, shifted by
 * +48 once, and written to the v3 key. With no usable v2 either, migrates v1 the same way (v1 backup
 * as before, then v1 to v2 to v3). The v1 and v2 keys stay byte-identical. If a key cannot be READ,
 * nothing is migrated or written: he plays from a fresh world in memory, nothing is lost.
 */
export function readSave(storage: Storage | null): SaveData | null {
  if (!storage) return null;
  try {
    const session = sessionOf(storage);
    session.mode = 'ok';
    const v3 = readKey(storage, SAVE_KEY);
    if (!v3.ok) { session.mode = 'unreadable'; return null; }
    const current = inspectSave(v3.raw, [3]);
    session.prizeSnapshots = current ? prizeSnapshots(current.data) : undefined;
    const grumpStats = current?.data.grumpStats;
    session.grumpStats = grumpStats ? [...grumpStats] : null;
    if (current) {
      if (current.skipped > 0) preserveBad(storage, v3.raw as string); // retried by storeSave if it fails now
      return current.data;
    }
    // Migration happens ONLY when the v3 key is ABSENT. A v3 that is present but unusable (damaged,
    // a newer version, an old payload under the new key) is never replaced by the older v2 or v1
    // game: a newer version is never touched at all; a damaged one is copied to a .bad slot (the
    // existing rule, so a later save may replace it only once that copy exists). He plays a fresh
    // world in memory and the old keys keep his older game untouched.
    if (v3.raw !== null) {
      const stored = parseExisting(v3.raw);
      if (!(stored && typeof stored.version === 'number' && stored.version > 3)) preserveBad(storage, v3.raw);
      return null;
    }
    for (const [key, backup] of [[V2_SAVE_KEY, BACKUP_V2_KEY], [LEGACY_SAVE_KEY, BACKUP_KEY]] as const) {
      const old = readKey(storage, key);
      if (!old.ok) { session.mode = 'unreadable'; return null; }
      if (old.raw === null) continue;
      backupOnce(storage, backup, old.raw);
      // The v2 key only ever held v1 or v2 payloads; the v1 key only v1.
      const migrated = inspectSave(old.raw, key === V2_SAVE_KEY ? [1, 2] : [1]);
      if (!migrated) continue; // a corrupt v2 falls back to v1, as the step 2 build did
      session.pendingMigration = true;
      storeSave(storage, migrated.data); // refused (and retried by the autosave) if a damaged v3 could not be kept
      return migrated.data;
    }
    return null;
  } catch {
    return null;
  }
}

/** How far (blocks) he must walk from the last written spot before position alone counts as a change. */
export const SAVE_MOVE_THRESHOLD = 1;

/** Returns a disposer for the timer and visibility listener. The home land's autosave: see startAutosaver for the rules. */
export function startAutosave(
  game: Game, seed: number, storage: Storage | null, flags: SaveFlags = { ledToVillage: false },
  /** The herd's positions ride along on every save; a gift (game.herdRevision) marks the save dirty. */
  animals?: () => SavedAnimalTuple[],
  /** Read live like `flags`: a gift, a visit or a solve marks the save dirty. */
  wizard?: WizardState,
  /** The grumps, friends and spawner numbers ride along on every save; a hit or cheer-up (game.grumpRevision) marks it dirty. */
  grumps?: () => SavedGrumps,
  onHiddenSave?: () => void,
): () => void {
  return startAutosaver({
    game, storage, onHiddenSave,
    // `flags` is read live, so flipping ledToVillage later also triggers a save.
    state: () => [flags, wizard ?? null],
    write: () => storeSave(storage, serialise(game, seed, flags, Date.now(), animals?.(), wizard, grumps?.())),
  });
}

export interface AutosaverOptions {
  game: Game;
  storage: Storage | null;
  /** Writes the land being played and says whether it worked: which keys that means is the caller's one decision. */
  write: () => boolean;
  /** Anything outside the game itself whose change should be saved (compared as JSON). */
  state?: () => unknown;
  onHiddenSave?: () => void;
}

/** Saves every 10 s when something changed, and always when the page is hidden or left. Returns a disposer. */
export function startAutosaver({ game, storage, write, state, onHiddenSave }: AutosaverOptions): () => void {
  const snapshot = (): string => JSON.stringify([game.inventory.toJSON(), game.inventory.order(), game.inventory.itemsToJSON(), game.inventory.itemOrder(), game.farm.revision, game.herdRevision, game.grumpRevision, state?.() ?? null]);
  let savedInventory = snapshot();
  let savedPos = { ...game.player.pos };
  // Stays true until a write succeeds: a failed or refused write is retried, never forgotten.
  let pending = hasPendingMigration(storage);
  const moved = (): boolean => {
    const p = game.player.pos;
    return Math.hypot(p.x - savedPos.x, p.y - savedPos.y, p.z - savedPos.z) > SAVE_MOVE_THRESHOLD;
  };
  const save = (force: boolean): boolean => {
    const inventory = snapshot();
    if (!force && !pending && !game.world.isDirty() && inventory === savedInventory && !moved()) return false;
    pending = true;
    if (write()) {
      pending = false;
      game.world.markClean();
      savedInventory = inventory;
      savedPos = { ...game.player.pos };
      return true;
    }
    return false;
  };
  const timer = setInterval(() => save(false), 10_000);
  const onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden' && save(true)) onHiddenSave?.();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  const onPageHide = (): void => { save(true); };
  window.addEventListener('pagehide', onPageHide);
  return () => {
    window.removeEventListener('pagehide', onPageHide);
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
