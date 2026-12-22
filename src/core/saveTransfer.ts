import { applySave, inspectSave, LAND_KEY, LEGACY_SAVE_KEY, SAVE_KEY, SKY_KEY, V2_SAVE_KEY } from './save';
import { landMarkText, parseLandMark } from './skySave';
import { inspectSky } from './skySave';

/**
 * "Save a copy / load a copy": moves his saved game between devices as a plain file.
 * Pure and injectable (storage, clock, hashing). It only ever WRITES the game's current main save
 * key (SAVE_KEY, v3) and its pre-import slots, and checks everything with the game's own hardened
 * parser (inspectSave). It never writes the v1 or v2 keys, the .bad / .backup slots, or the usage
 * and controller keys.
 *
 * Across the move to the big world (save v3): a copy made by the build before holds the v2 key; it
 * is accepted, checked in its own 96 box and shifted +48 once by the same migration the game loads
 * with, and the migrated v3 save is what gets written. On a device whose v2 save has not reached
 * the v3 key yet (a refused or failed write), "save a copy" copies the LIVE game (see buildBundle).
 */

export const BUNDLE_FORMAT = 'blockpals-save-bundle';
export const BUNDLE_VERSION = 1;
export const MAX_BUNDLE_BYTES = 20 * 1024 * 1024;
/** Small non-save key: when the last copy was made. Never part of a bundle. */
export const TRANSFER_KEY = 'blockpals.transfer.v1';
const PREIMPORT_SLOTS = 3;

/** The previous games kept before an import replaced them: newest first. */
export const preimportKeys = (mainKey: string = SAVE_KEY): string[] =>
  Array.from({ length: PREIMPORT_SLOTS }, (_, i) => (i === 0 ? `${mainKey}.preimport` : `${mainKey}.preimport.${i + 1}`));

/**
 * Extra keys the grown-ups' reset must clear: the pre-import slots (this build's, and the ones the
 * build before made for the v2 key) and the transfer note.
 */
export const transferResetKeys = (mainKey: string = SAVE_KEY): string[] =>
  [...new Set([...preimportKeys(mainKey), ...preimportKeys(V2_SAVE_KEY), ...preimportKeys(SKY_KEY), TRANSFER_KEY])];

type Versions = ReadonlyArray<1 | 2 | 3>;

/**
 * Where a saved game may sit, in the order the game reads them, and which versions each may hold.
 * For the real main key: the v3 key, then the v2 key (read only). A custom key (tests) is on its own.
 */
const sourcesFor = (mainKey: string): Array<[string, Versions]> =>
  mainKey === SAVE_KEY ? [[SAVE_KEY, [3]], [V2_SAVE_KEY, [1, 2]]] : [[mainKey, [1, 2, 3]]];

/** The first source key that holds anything (null when none does). Throws if a read throws. */
function firstSaved(storage: Storage, mainKey: string): { key: string; raw: string; only: Versions } | null {
  for (const [key, only] of sourcesFor(mainKey)) {
    const raw = storage.getItem(key);
    if (raw !== null) return { key, raw, only };
  }
  return null;
}

export interface Bundle {
  format: typeof BUNDLE_FORMAT;
  formatVersion: number;
  createdAt: string;
  app?: string;
  keys: Record<string, string>;
  checksum: string;
}

export type Sha256 = (text: string) => Promise<string>;

export const webCryptoSha256: Sha256 = async text => {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('no WebCrypto');
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
};

/** The text the checksum covers: keys in sorted order, so the same content always gives the same sum. */
export function canonicalKeys(keys: Record<string, string>): string {
  // fromEntries defines own properties, so a key called __proto__ is kept like any other.
  return JSON.stringify(Object.fromEntries(Object.keys(keys).sort().map(k => [k, keys[k]])));
}

export interface TransferDeps {
  storage: Storage | null;
  now: () => number;
  sha256?: Sha256;
  app?: string;
  mainKey?: string;
  /**
   * Writes the running game to the main key now (the same forced save the game makes). True only
   * when the write succeeded, so the stored save is exactly the game being played.
   */
  flush?: () => boolean;
  /** The running game, serialised as a v3 save (used when the stored save could not be brought up to date). */
  snapshot?: () => string;
  /**
   * The running sky as a sky save (text), or null when the game is not in the sky. Used with `snapshot` so the live bag
   * and the live sky are copied together; a copy never pairs a live bag with an older stored sky.
   */
  skySnapshot?: () => string | null;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');
export const localDate = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
export const bundleFileName = (ms: number): string => `block-pals-saved-game-${localDate(ms)}.json`;

export type Failure = { ok: false; reason: string; message: string };
const fail = (reason: string, message: string): Failure => ({ ok: false, reason, message });

/** `skyLeftOut`: a sky save exists on this device but could not go in the copy (damaged, newer, or unreadable), so say so. */
export type ExportResult = { ok: true; bundle: Bundle; text: string; fileName: string; skyLeftOut?: boolean } | Failure;

const STALE = 'The latest play has not been saved on this device yet, so no copy was made. Close this, play for a moment and try again. Nothing has been changed.';

/**
 * Never hands out stale progress (review finding 3 and its recheck). For the real main key: the
 * running game is written first (`flush`); only if that worked is the stored v3 copied, byte for
 * byte. Otherwise (a full storage, a migration still waiting, no flush given) the live game itself
 * (`snapshot`) is copied. With neither, nothing is assumed fresh: a gentle message, no file. The
 * older v2 is never exported in its place, and a damaged v3 is always refused.
 */
export async function buildBundle(deps: TransferDeps): Promise<ExportResult> {
  const mainKey = deps.mainKey ?? SAVE_KEY;
  const storage = deps.storage;
  if (!storage) return fail('storage', 'This browser is not letting the game keep anything, so there is nothing to copy.');
  const only: Versions = mainKey === SAVE_KEY ? [3] : [1, 2, 3];
  const read = (): string | null => storage.getItem(mainKey);
  let raw: string | null;
  try { raw = read(); } catch {
    return fail('storage', 'The saved game could not be read just now, so no copy was made. Nothing has been changed.');
  }
  const invalid = fail('invalid', 'The saved game on this device could not be read, so it was not copied. Nothing has been changed.');
  if (raw !== null && !inspectSave(raw, only)) return invalid;
  let text: string | null = raw;
  let live = false;
  if (mainKey === SAVE_KEY) {
    // The stored save is trusted as current ONLY when the running game was just written to it.
    let flushed = false;
    if (deps.flush) {
      try { flushed = deps.flush() === true; } catch { flushed = false; }
      if (flushed) {
        try { raw = read(); } catch { raw = null; flushed = false; }
        if (raw !== null && !inspectSave(raw, only)) return invalid;
      }
    }
    if (flushed) {
      text = raw;
    } else if (deps.snapshot) {
      // Not written (or no way to write): the live game is the copy, never the possibly older stored one.
      try { text = deps.snapshot(); } catch { text = null; }
      if (text === null || !inspectSave(text, [3])) return invalid;
      live = true;
    } else {
      // No way to know the stored save is current: say so gently rather than assume it.
      let anything = raw !== null;
      try { anything ||= sourcesFor(mainKey).slice(1).some(([key]) => storage.getItem(key) !== null) || storage.getItem(LEGACY_SAVE_KEY) !== null; } catch { anything = true; }
      if (anything) return fail('stale', STALE);
      text = null;
    }
  }
  if (text === null) return fail('nosave', 'There is no saved game on this device yet. Play for a little while first, then try again.');
  const keys: Record<string, string> = { [mainKey]: text };
  let skyLeftOut = false;
  if (mainKey === SAVE_KEY) {
    // The sky save travels with the home save. One that cannot be read at all (or is from a newer build) is left out:
    // it stays where it is on this device. A storage that throws means no copy, never a copy missing the sky.
    let sky: string | null;
    if (live && deps.skySnapshot) {
      // The bag is the live one, so the sky must be the live one too (null: he is at home, the stored sky is current).
      let liveSky: string | null;
      try { liveSky = deps.skySnapshot(); } catch { return fail('stale', STALE); }
      if (liveSky !== null && !inspectSky(liveSky)) return fail('stale', STALE);
      try { sky = liveSky ?? storage.getItem(SKY_KEY); } catch {
        return fail('storage', 'The saved game could not be read just now, so no copy was made. Nothing has been changed.');
      }
    } else {
      try { sky = storage.getItem(SKY_KEY); } catch {
        return fail('storage', 'The saved game could not be read just now, so no copy was made. Nothing has been changed.');
      }
    }
    if (sky !== null && inspectSky(sky)) keys[SKY_KEY] = sky; else if (sky !== null) skyLeftOut = true;
  }
  try {
    const checksum = await (deps.sha256 ?? webCryptoSha256)(canonicalKeys(keys));
    const createdAt = new Date(deps.now()).toISOString();
    const bundle: Bundle = { format: BUNDLE_FORMAT, formatVersion: BUNDLE_VERSION, createdAt, ...(deps.app ? { app: deps.app } : {}), keys, checksum };
    return { ok: true, bundle, text: JSON.stringify(bundle), fileName: bundleFileName(deps.now()), ...(skyLeftOut ? { skyLeftOut: true } : {}) };
  } catch {
    return fail('crypto', 'This browser cannot make the safety check for the file (it needs a secure https address). No copy was made.');
  }
}

export function readTransferNote(storage: Storage | null): { lastExportAt: string | null } {
  try {
    const raw = storage?.getItem(TRANSFER_KEY);
    if (!raw) return { lastExportAt: null };
    const v = JSON.parse(raw) as { lastExportAt?: unknown };
    return { lastExportAt: typeof v.lastExportAt === 'string' && !Number.isNaN(Date.parse(v.lastExportAt)) ? v.lastExportAt : null };
  } catch { return { lastExportAt: null }; }
}

export function writeTransferNote(storage: Storage | null, lastExportAt: string): void {
  try { storage?.setItem(TRANSFER_KEY, JSON.stringify({ lastExportAt })); } catch { /* a missing note is harmless */ }
}

export interface Preview {
  /** When the copy was made (ISO). */
  createdAt: string;
  /** Blocks he changed (dug or placed) in the copy. */
  edits: number;
  /** Things in his bag in the copy (blocks and items, counted by quantity). */
  items: number;
  /** Individual damaged entries the game will leave out. */
  skipped: number;
  /** Blocks changed in the game currently on this device, or null when there is none. */
  currentEdits: number | null;
}

/** `sky` is the sky save inside the copy, when it has one (an older copy has none). */
export type ParseResult = { ok: true; raw: string; sky?: string; preview: Preview } | Failure;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const sumCounts = (r: unknown): number =>
  isRecord(r) ? Object.values(r).reduce<number>((a, n) => a + (typeof n === 'number' && n > 0 ? n : 0), 0) : 0;

/** Checks a chosen file's text completely, without writing anything. */
export async function parseBundle(text: string, deps: TransferDeps): Promise<ParseResult> {
  const mainKey = deps.mainKey ?? SAVE_KEY;
  if (text.length > MAX_BUNDLE_BYTES || new TextEncoder().encode(text).length > MAX_BUNDLE_BYTES) return fail('big', 'That file is much too big to be a saved game. Nothing has been changed.');
  if (text.trim() === '') return fail('empty', 'That file is empty. Nothing has been changed.');
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return fail('garbage', 'That file is not a Block Pals saved game. Nothing has been changed.'); }
  if (!isRecord(parsed) || parsed.format !== BUNDLE_FORMAT) return fail('format', 'That file is not a Block Pals saved game. Nothing has been changed.');
  const v = parsed.formatVersion;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) return fail('format', 'That file is not a Block Pals saved game. Nothing has been changed.');
  if (v > BUNDLE_VERSION) return fail('newer', 'This copy was made by a newer version of the game. Open the game on the other device, update it, and try again. Nothing has been changed.');
  const keys = parsed.keys;
  if (!isRecord(keys) || typeof parsed.checksum !== 'string') return fail('format', 'That file is not a complete saved game. Nothing has been changed.');
  if (!Object.values(keys).every(x => typeof x === 'string')) return fail('format', 'That file is not a complete saved game. Nothing has been changed.');
  let sum: string;
  try { sum = await (deps.sha256 ?? webCryptoSha256)(canonicalKeys(keys as Record<string, string>)); } catch {
    return fail('crypto', 'This browser cannot do the safety check on the file (it needs a secure https address). Nothing has been changed.');
  }
  if (sum !== parsed.checksum) return fail('checksum', 'That file looks damaged or has been edited, so it was not used. Nothing has been changed.');
  // The newest key the copy holds, read with the versions the game itself accepts from that key.
  const source = sourcesFor(mainKey).find(([key]) => typeof keys[key] === 'string');
  if (!source) return fail('key', 'That copy was made by a different version of the game, so it cannot be loaded here. Nothing has been changed.');
  const [sourceKey, only] = source;
  const checked = inspectSave(keys[sourceKey] as string, only); // the SAME hardened parser the game loads with
  if (!checked) return fail('invalid', 'The saved game inside that file could not be read, so it was not used. Nothing has been changed.');
  // A v3 copy is written byte for byte; an older one is written as the v3 save the game migrated it to.
  const raw = sourceKey === mainKey ? keys[sourceKey] as string : JSON.stringify(checked.data);
  try { applySave(checked.data, 0); } catch { // dry run: the world has to build
    return fail('invalid', 'The saved game inside that file could not be built into a world, so it was not used. Nothing has been changed.');
  }
  let currentEdits: number | null = null;
  try {
    const found = deps.storage ? firstSaved(deps.storage, mainKey) : null;
    const cur = found ? inspectSave(found.raw, found.only) : null;
    currentEdits = cur ? cur.data.edits.length : null;
  } catch { currentEdits = null; }
  let sky: string | undefined;
  if (mainKey === SAVE_KEY && keys[SKY_KEY] !== undefined) {
    if (!inspectSky(keys[SKY_KEY] as string)) return fail('invalid', 'The sky inside that file could not be read, so it was not used. Nothing has been changed.');
    sky = keys[SKY_KEY] as string;
  }
  const d = checked.data as unknown as { edits: unknown[]; inventory?: unknown; items?: unknown };
  return {
    ok: true,
    raw,
    ...(sky !== undefined ? { sky } : {}),
    preview: {
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
      edits: d.edits.length,
      items: sumCounts(d.inventory) + sumCounts(d.items),
      skipped: checked.skipped,
      currentEdits,
    },
  };
}

export interface CommitDeps {
  storage: Storage | null;
  mainKey?: string;
  /** The sky save from the copy (ParseResult.sky). Without one, an existing sky save is left alone. */
  sky?: string;
  /** Stops autosave and any pending write so the running game cannot overwrite the import. */
  stopAutosave: () => void;
  /** Called when the import is abandoned, so the game keeps saving. */
  resumeAutosave?: () => void;
}

export type CommitResult = { ok: true } | Failure;

/**
 * All or nothing. Order: stop autosave, read everything first, rotate the pre-import copies
 * (oldest first, so the most recent previous game is never lost), then one write to the main key.
 * Every write is read back; on any failure every key touched is put back as it was (and checked),
 * so the whole storage ends as it started. Never writes anything else.
 */
export function commitImport(raw: string, deps: CommitDeps): CommitResult {
  const mainKey = deps.mainKey ?? SAVE_KEY;
  const storage = deps.storage;
  const abandon = (message: string): CommitResult => {
    try { deps.resumeAutosave?.(); } catch { /* nothing more to do */ }
    return fail('storage', message);
  };
  if (!storage) return abandon('This browser is not letting the game keep anything. Nothing has been changed.');
  deps.stopAutosave();
  const slots = preimportKeys(mainKey);
  const skySlots = preimportKeys(SKY_KEY);
  const real = mainKey === SAVE_KEY;
  const originals = new Map<string, string | null>();
  let current: string | null;
  let currentSky: string | null = null;
  let land: string | null = null;
  try {
    current = storage.getItem(mainKey);
    originals.set(mainKey, current);
    for (const k of slots) originals.set(k, storage.getItem(k));
    if (real) {
      land = storage.getItem(LAND_KEY);
      originals.set(LAND_KEY, land);
      if (deps.sky !== undefined) {
        currentSky = storage.getItem(SKY_KEY);
        originals.set(SKY_KEY, currentSky);
        for (const k of skySlots) originals.set(k, storage.getItem(k));
      }
    }
  } catch {
    return abandon('The current game could not be read. Nothing has been changed.');
  }
  // The complete list of writes, decided up front: oldest copy first, the new main save last.
  const steps: Array<[string, string]> = [];
  if (current !== null && current !== raw && current !== originals.get(slots[0])) {
    for (let i = slots.length - 1; i >= 1; i--) {
      const older = originals.get(slots[i - 1]);
      if (older !== null && older !== undefined) steps.push([slots[i], older]);
    }
    steps.push([slots[0], current]);
  }
  // The sky save (when the copy has one) replaces the current one the same way, the old one rotating into its own slots.
  if (real && deps.sky !== undefined) {
    if (currentSky !== null && currentSky !== deps.sky && currentSky !== originals.get(skySlots[0])) {
      for (let i = skySlots.length - 1; i >= 1; i--) {
        const older = originals.get(skySlots[i - 1]);
        if (older !== null && older !== undefined) steps.push([skySlots[i], older]);
      }
      steps.push([skySlots[0], currentSky]);
    }
    steps.push([SKY_KEY, deps.sky]);
  }
  // After a load he is at home, whatever land the marker said before. The trip count stays, so an old tab is still noticed.
  const atHome = landMarkText({ ...parseLandMark(land), land: 'home' });
  if (real && land !== null && land !== atHome) steps.push([LAND_KEY, atHome]);
  steps.push([mainKey, raw]);
  const touched: string[] = [];
  try {
    for (const [key, value] of steps) {
      touched.push(key);
      storage.setItem(key, value);
      if (storage.getItem(key) !== value) throw new Error('verify');
    }
  } catch {
    // Put every key we touched back exactly as it was, then check it really is back.
    let back = true;
    // Newest write first (the big new main save), so space is freed before older backups go back; a second pass retries any that failed.
    let pending = [...touched].reverse();
    for (let pass = 0; pass < 2 && pending.length > 0; pass++) {
      const failed: string[] = [];
      for (const key of pending) {
        const was = originals.get(key) as string | null;
        try { if (was === null) storage.removeItem(key); else storage.setItem(key, was); } catch { failed.push(key); }
      }
      pending = failed;
    }
    if (pending.length > 0) back = false;
    try { for (const key of touched) if (storage.getItem(key) !== originals.get(key)) back = false; } catch { back = false; }
    return back
      ? abandon('There was not enough room, or the browser refused to save, so the game was not replaced. Nothing has been changed.')
      : abandon('Something went wrong part way and the earlier games could not all be put back. Please do not load another copy; the game on this device is still playable.');
  }
  return { ok: true };
}

/** "5 March 2026" style, British English. */
export function describeDate(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 'unknown';
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}
