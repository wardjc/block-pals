import type { WizardState } from '../game/wizardTrade';
import { SKY_WORLD } from './bounds';
import type { Inventory } from './inventory';
import {
  BAD_SKY_KEY, LAND_KEY, PRIZE_BLOCK_IDS, SAVE_KEY, SKY_KEY, cleanFarm, inspectSave, isPrizeBlock, isRecord, readKey, spares, preserveBad, storeSave, validEdit, validShape, withDinoProgress,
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

/** What a read of the sky save found. Only `none` and `ok` allow it to be written over without a second thought. */
export type SkyRead =
  | { status: 'none' }
  | { status: 'ok'; sky: SkySave }
  | { status: 'unreadable' }
  | { status: 'newer' }
  | { status: 'damaged' };

interface SkySession {
  /** unreadable: the key could not be READ at boot, so nothing is written until it is readable and empty. conflict: it holds a save this page never loaded. */
  mode: 'ok' | 'unreadable' | 'conflict';
  /** A sky write was left ahead of v3 and could not be undone: the caller keeps the save pending and retries. */
  retry: boolean;
}
const sessions = new WeakMap<Storage, SkySession>();
const sessionOf = (storage: Storage): SkySession => {
  let s = sessions.get(storage);
  if (!s) { s = { mode: 'ok', retry: false }; sessions.set(storage, s); }
  return s;
};

/** True while a sky write could not be undone after v3 was refused: keep the save pending and try again. */
export function skyNeedsRetry(storage: Storage | null): boolean {
  return storage !== null && (sessions.get(storage)?.retry ?? false);
}

function peek(storage: Storage): { read: SkyRead; raw: string | null; parsed: Parsed | null } {
  const r = readKey(storage, SKY_KEY);
  if (!r.ok) return { read: { status: 'unreadable' }, raw: null, parsed: null };
  if (r.raw === null) return { read: { status: 'none' }, raw: null, parsed: null };
  const parsed = inspectSky(r.raw);
  if (parsed) return { read: { status: 'ok', sky: parsed.data }, raw: r.raw, parsed };
  return { read: { status: isNewer(r.raw) ? 'newer' : 'damaged' }, raw: r.raw, parsed: null };
}

/**
 * The stored sky save and why, for the boot read (this also starts the page's session: a failed read here means nothing
 * is written until the key is readable AND empty). Never throws.
 */
export function readSky(storage: Storage | null): SkyRead {
  if (!storage) return { status: 'unreadable' };
  const p = peek(storage);
  const session = sessionOf(storage);
  session.mode = p.read.status === 'unreadable' ? 'unreadable' : 'ok';
  return p.read;
}

/**
 * Whether the sky save can be written (so he can be in the sky at all): readable, not from a newer build, and not
 * damaged unless a copy of it is kept first. A damaged one is copied to `.bad` here. Never throws.
 */
function gate(storage: Storage): { ok: boolean; raw: string | null; parsed: Parsed | null } {
  const session = sessionOf(storage);
  const p = peek(storage);
  const no = { ok: false, raw: p.raw, parsed: p.parsed };
  if (p.read.status === 'unreadable' || session.mode === 'conflict') return no;
  if (session.mode === 'unreadable') {
    if (p.raw !== null) { session.mode = 'conflict'; return no; }
    session.mode = 'ok';
  }
  if (p.read.status === 'newer') return no;
  if ((p.read.status === 'damaged' || (p.parsed && p.parsed.skipped > 0)) && !preserveBad(storage, p.raw as string, spares(BAD_SKY_KEY))) return no;
  return { ok: true, raw: p.raw, parsed: p.parsed };
}

/** The arch only opens, and the sky is only entered, when the sky save can be written. */
export function skyUsable(storage: Storage | null): boolean {
  if (!storage) return false;
  try { return gate(storage).ok; } catch { return false; }
}

/** What the marker key says: the land, and how many trips through the arch there have been. */
export interface LandMark { land: Land; trips: number }

/** `sky:3` is the sky on the third trip. A plain `home` or `sky` is trip 0; anything else, or nothing, is home, trip 0. */
export function parseLandMark(raw: string | null): LandMark {
  const m = /^(home|sky)(?::(\d{1,15}))?$/.exec(raw ?? '');
  return m ? { land: m[1] as Land, trips: Number(m[2] ?? 0) } : { land: 'home', trips: 0 };
}

export const landMarkText = (m: LandMark): string => (m.trips > 0 ? `${m.land}:${m.trips}` : m.land);

/** The marker as stored, whether or not that land is unlocked. Null when the storage cannot be read. Never throws. */
export function readLandMark(storage: Storage | null): LandMark | null {
  if (!storage) return null;
  const r = readKey(storage, LAND_KEY);
  return r.ok ? parseLandMark(r.raw) : null;
}

/** Home for anything missing, damaged or not unlocked. Never throws. */
export function readLand(storage: Storage | null, wizard: StarWins | WizardState): Land {
  return readLandMark(storage)?.land === 'sky' && skyOpen(wizard) && skyUsable(storage) ? 'sky' : 'home';
}

/**
 * Marks the land the next load opens in. False when the storage refuses. Never throws. The trip count is kept, and goes
 * up by one with `trip` (he went through the arch): land and count are one value, so they can never disagree.
 */
export function setLand(storage: Storage | null, land: Land, trip = false): boolean {
  if (!storage) return false;
  try {
    const { trips } = parseLandMark(storage.getItem(LAND_KEY));
    storage.setItem(LAND_KEY, landMarkText({ land, trips: trips + (trip ? 1 : 0) }));
    return true;
  } catch {
    return false;
  }
}

const prizesIn = (edits: SkySave['edits']): Partial<Record<number, number>> => {
  const out: Partial<Record<number, number>> = {};
  for (const e of edits) if (isPrizeBlock(e[3])) out[e[3]] = (out[e[3]] ?? 0) + 1;
  return out;
};

/**
 * Saves the sky and the shared bag together: the sky key first, then v3. The v3 write is the ordinary storeSave (all its
 * guards stay), given the STORED home save with only the bag (inventory, items and both orders) replaced, so every home
 * field, savedAt included, comes back unchanged. The one addition is `wizard`: Professor Fossil's wins and bones are made
 * here, so those fields (only those) are raised to the live ones. If v3 is refused or throws, the sky key is put back as it was (removed
 * if there was none) and this returns false, so neither key is ever ahead of the other.
 *
 * Refuses (false, nothing written) when a sky save from a newer build is stored, when the storage cannot be read, or
 * when a damaged stored sky save cannot first be copied to `blockpals.sky.v1.bad`. `home` is only the fallback when no
 * stored home save can be read. `sky` is cleaned like a loaded one (edits against the block table), and a higher stored
 * `gen` is never lowered.
 */
export function storeSky(storage: Storage | null, sky: SkySave, home: SaveData, bag: Inventory, wizard?: WizardState): boolean {
  if (!storage) return false;
  try {
    const next = inspectSky(JSON.stringify(sky));
    if (!next) return false;
    const g = gate(storage);
    if (!g.ok) return false;
    const stored = g.parsed;
    const out = next.data;
    if (stored) out.gen = Math.max(out.gen, stored.data.gen);

    // The stored home save is the truth; a damaged one is kept BEFORE anything is written, a newer one stops us now.
    const v3 = readKey(storage, SAVE_KEY);
    if (!v3.ok) return false;
    if (v3.raw !== null) {
      try {
        const v = (JSON.parse(v3.raw) as { version?: unknown } | null)?.version;
        if (typeof v === 'number' && v > 3) return false;
      } catch { /* damaged: handled below */ }
    }
    const checked = inspectSave(v3.raw, [3]);
    // The same rule as storeSave: a few dropped bag entries are copied when there is room, but never stop him saving.
    if (v3.raw !== null && (!checked || checked.skipped > 0) && !preserveBad(storage, v3.raw)
      && (!checked || checked.skipped > checked.bagSkipped)) return false;
    const base = checked?.data ?? home;
    const items = bag.itemsToJSON();
    const itemOrder = bag.itemOrder();
    const data: SaveData = { ...base, inventory: bag.toJSON(), order: bag.order() };
    if (itemOrder.length > 0) { data.items = items; data.itemOrder = itemOrder; } else { delete data.items; delete data.itemOrder; }

    const progress = wizard && withDinoProgress(base.wizard, wizard);
    if (progress) data.wizard = progress;

    const was = prizesIn(stored?.data.edits ?? []);
    const now = prizesIn(out.edits);
    const skyPrizes: Partial<Record<number, number>> = {};
    for (const id of PRIZE_BLOCK_IDS) {
      const n = (now[id] ?? 0) - (was[id] ?? 0);
      if (n !== 0) skyPrizes[id] = n;
    }

    const session = sessionOf(storage);
    try { storage.setItem(SKY_KEY, JSON.stringify(out)); } catch { return false; }
    let ok = false;
    try { ok = storeSave(storage, data, { skyPrizes }); } catch { ok = false; }
    if (!ok) {
      let back = true;
      try {
        if (g.raw === null) storage.removeItem(SKY_KEY); else storage.setItem(SKY_KEY, g.raw);
        back = storage.getItem(SKY_KEY) === g.raw;
      } catch { back = false; }
      session.retry = !back;
      return false;
    }
    session.retry = false;
    return true;
  } catch {
    return false;
  }
}
