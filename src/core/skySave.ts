import type { WizardState } from '../game/wizardTrade';
import { SKY_WORLD } from './bounds';
import type { Inventory } from './inventory';
import { isStarBlock, STAR_BLOCKS } from './mythical';
import {
  BAD_SKY_KEY, LAND_KEY, SAVE_KEY, SKY_KEY, cleanFarm, inspectSave, isRecord, readKey, spares, preserveBad, storeSave, validEdit, validShape,
  type SaveData,
} from './save';
import { skyOpen, type StarWins } from './skyGate';

export { LAND_KEY, SKY_KEY } from './save';

/** The land he is in: his home world, or the sky islands. */
export type Land = 'home' | 'sky';

/**
 * The sky land's own save. Same shape as the home save for the parts the sky has (edits, player, crops, trees,
 * savedAt), in SKY_WORLD coordinates. The bag is NOT here: it is shared and lives in the v3 save.
 */
export interface SkySave {
  version: 1;
  /** Sky generator version that made the world the edits sit on. */
  gen: number;
  seed: number;
  edits: Array<[number, number, number, number]>;
  player: { x: number; y: number; z: number };
  crops?: Array<[number, number, number, number]>;
  trees?: Array<[number, number, number, number, number]>;
  /** Milliseconds since the epoch when this was written. */
  savedAt?: number;
}

/** The newest sky save version this build understands. */
const SKY_VERSION = 1;

type Parsed = { data: SkySave; skipped: number };

/**
 * Reads a sky save the way the home save is read: structural problems reject it (null); individual bad edits, crops
 * and trees are skipped one by one, so a valid edit is never lost. Edits are checked against the block table.
 */
export function inspectSky(raw: string | null): Parsed | null {
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed) || parsed.version !== SKY_VERSION) return null;
    if (!validShape(parsed) || !Number.isSafeInteger(parsed.gen) || (parsed.gen as number) < 1) return null;
    const edits = (parsed.edits as unknown[]).filter((e): e is [number, number, number, number] => validEdit(e, SKY_WORLD))
      .map(e => [e[0], e[1], e[2], e[3]] as [number, number, number, number]);
    const player = parsed.player as { x: number; y: number; z: number };
    const farm = cleanFarm(parsed, SKY_WORLD);
    const data: SkySave = {
      version: SKY_VERSION, gen: parsed.gen as number, seed: parsed.seed as number, edits,
      player: { x: player.x, y: player.y, z: player.z },
    };
    if (farm.crops) data.crops = farm.crops;
    if (farm.trees) data.trees = farm.trees;
    if (farm.savedAt !== undefined) data.savedAt = farm.savedAt;
    return { data, skipped: (parsed.edits as unknown[]).length - edits.length };
  } catch {
    return null;
  }
}

/** True when the text is a sky save from a newer build: never touched, never overwritten. */
function isNewer(raw: string): boolean {
  try {
    const v = JSON.parse(raw) as unknown;
    return isRecord(v) && typeof v.version === 'number' && v.version > SKY_VERSION;
  } catch { return false; }
}

/** The stored sky save, or null when it is missing, damaged, from a newer build or unreadable. Never throws. */
export function readSky(storage: Storage | null): SkySave | null {
  if (!storage) return null;
  const r = readKey(storage, SKY_KEY);
  return r.ok ? inspectSky(r.raw)?.data ?? null : null;
}

/** Whether this device can read and write a sky save: false for one from a newer build, or damaged with no room for a copy. */
export function skyUsable(storage: Storage | null): boolean {
  if (!storage) return false;
  const r = readKey(storage, SKY_KEY);
  if (!r.ok) return false;
  if (r.raw === null) return true;
  if (isNewer(r.raw)) return false;
  const s = inspectSky(r.raw);
  return (s !== null && s.skipped === 0) || preserveBad(storage, r.raw, spares(BAD_SKY_KEY));
}

/** Home for anything missing, damaged or not unlocked. Never throws. */
export function readLand(storage: Storage | null, wizard: StarWins | WizardState): Land {
  if (!storage) return 'home';
  const r = readKey(storage, LAND_KEY);
  return r.ok && r.raw === 'sky' && skyOpen(wizard) ? 'sky' : 'home';
}

/** Marks the land the next load opens in. False when the storage refuses. Never throws. */
export function setLand(storage: Storage | null, land: Land): boolean {
  if (!storage) return false;
  try {
    storage.setItem(LAND_KEY, land);
    return true;
  } catch {
    return false;
  }
}

const starsIn = (edits: SkySave['edits']): Partial<Record<number, number>> => {
  const out: Partial<Record<number, number>> = {};
  for (const e of edits) if (isStarBlock(e[3])) out[e[3]] = (out[e[3]] ?? 0) + 1;
  return out;
};

/**
 * Saves the sky and the shared bag together: the sky key first, then v3. The v3 write is the ordinary storeSave (all its
 * guards stay), given the STORED home save with only the bag (inventory, items and both orders) replaced, so every home
 * field, savedAt included, comes back unchanged. If v3 is refused or throws, the sky key is put back as it was (removed
 * if there was none) and this returns false, so neither key is ever ahead of the other.
 *
 * Refuses (false, nothing written) when a sky save from a newer build is stored, when the storage cannot be read, or
 * when a damaged stored sky save cannot first be copied to `blockpals.sky.v1.bad`. `home` is only the fallback when no
 * stored home save can be read. `sky` is cleaned like a loaded one (edits against the block table), and a higher stored
 * `gen` is never lowered.
 */
export function storeSky(storage: Storage | null, sky: SkySave, home: SaveData, bag: Inventory): boolean {
  if (!storage) return false;
  try {
    const next = inspectSky(JSON.stringify(sky));
    if (!next) return false;
    const prev = readKey(storage, SKY_KEY);
    if (!prev.ok) return false;
    const stored = inspectSky(prev.raw);
    if (prev.raw !== null) {
      if (isNewer(prev.raw)) return false;
      if ((!stored || stored.skipped > 0) && !preserveBad(storage, prev.raw, spares(BAD_SKY_KEY))) return false;
    }
    const out = next.data;
    if (stored) out.gen = Math.max(out.gen, stored.data.gen);

    // The stored home save is the truth; the bag is the only thing that changes in the sky.
    const v3 = readKey(storage, SAVE_KEY);
    if (!v3.ok) return false;
    const base = inspectSave(v3.raw, [3])?.data ?? home;
    const items = bag.itemsToJSON();
    const itemOrder = bag.itemOrder();
    const data: SaveData = { ...base, inventory: bag.toJSON(), order: bag.order() };
    if (itemOrder.length > 0) { data.items = items; data.itemOrder = itemOrder; } else { delete data.items; delete data.itemOrder; }

    const was = starsIn(stored?.data.edits ?? []);
    const skyPlaced: Partial<Record<number, number>> = {};
    const now = starsIn(out.edits);
    for (const id of STAR_BLOCKS) {
      const n = (now[id] ?? 0) - (was[id] ?? 0);
      if (n > 0) skyPlaced[id] = n;
    }

    try { storage.setItem(SKY_KEY, JSON.stringify(out)); } catch { return false; }
    let ok = false;
    try { ok = storeSave(storage, data, { skyPlaced }); } catch { ok = false; }
    if (!ok) {
      try { if (prev.raw === null) storage.removeItem(SKY_KEY); else storage.setItem(SKY_KEY, prev.raw); } catch { /* nothing more can be done */ }
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
