import { JOBS } from '../content/jobs';
import type { HomeVillagerId } from '../content/villagers';
import { BlockId } from './blocks';
import { ItemId, type StackId } from './items';

/**
 * Friendship in the v3 save: one optional `friendship` field (`friends` already means the grump friends).
 * Everything in it only ever goes up, so a stale tab can be merged without lowering anything. Every part
 * is cleaned on its own; a bad one is dropped and never costs anything else.
 */
export const FOLK: readonly HomeVillagerId[] = ['bramble', 'pebble', 'fern', 'willow'];
export const MAX_HEARTS = 5;
const TURN_MAX = 100_000;

/** The one-time present of a best friend. */
export const PRESENTS: Record<HomeVillagerId, { id: StackId; n: number }> = {
  bramble: { id: ItemId.Cake, n: 2 },
  pebble: { id: BlockId.Lamp, n: 8 },
  fern: { id: ItemId.AppleSapling, n: 4 },
  willow: { id: BlockId.WoolWhite, n: 8 },
};

/** The one job he has: whose, which turn of theirs it was offered on, and what he has done of it. */
export interface SavedJob { who: HomeVillagerId; at: number; have: number }

type Per<T> = Partial<Record<HomeVillagerId, T>>;

export interface Friendship {
  hearts?: Per<number>;
  /** The present has been given. */
  gifts?: Per<true>;
  /** The local date (YYYY-MM-DD) he last shared their favourite food. */
  shared?: Per<string>;
  /** The first trade with this shopkeeper has had its heart. */
  traded?: Per<true>;
  /** Jobs finished or put down: it picks the next one, and a job from an earlier turn is over. */
  turn?: Per<number>;
  job?: SavedJob;
}

/** The live state: every record present. */
export type FriendState = Required<Omit<Friendship, 'job'>> & { job?: SavedJob };

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

export const jobDef = (who: HomeVillagerId, turn: number) => JOBS[who][turn % JOBS[who].length];

function per<T>(value: unknown, clean: (v: unknown) => T | undefined): Per<T> {
  const out: Per<T> = {};
  if (!isRecord(value)) return out;
  for (const who of FOLK) {
    const v = clean(value[who]);
    if (v !== undefined) out[who] = v;
  }
  return out;
}

const count = (max: number) => (v: unknown): number | undefined => (isInt(v) && v > 0 ? Math.min(max, v) : undefined);
const yes = (v: unknown): true | undefined => (v === true ? true : undefined);
const date = (v: unknown): string | undefined => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

function cleanJob(value: unknown, turn: Per<number>): SavedJob | undefined {
  if (!isRecord(value)) return undefined;
  const who = FOLK.find(f => f === value.who);
  if (!who || value.at !== (turn[who] ?? 0)) return undefined;
  const have = isInt(value.have) ? Math.min(jobDef(who, value.at).n, Math.max(0, value.have)) : 0;
  return { who, at: value.at, have };
}

export function friendState(value: unknown): FriendState {
  const v = isRecord(value) ? value : {};
  const turn = per(v.turn, count(TURN_MAX));
  const traded = per(v.traded, yes);
  delete traded.fern;
  delete traded.willow;
  const out: FriendState = {
    hearts: per(v.hearts, count(MAX_HEARTS)), gifts: per(v.gifts, yes), shared: per(v.shared, date), traded, turn,
  };
  const job = cleanJob(v.job, turn);
  if (job) out.job = job;
  return out;
}

/** What is written: empty parts left out, and nothing at all while there is nothing. A fresh copy. */
export function cleanFriendship(value: unknown): Friendship | undefined {
  const s = friendState(value);
  const out: Friendship = {};
  for (const key of ['hearts', 'gifts', 'shared', 'traded', 'turn'] as const) {
    if (Object.keys(s[key]).length > 0) Object.assign(out, { [key]: s[key] });
  }
  if (s.job) out.job = s.job;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The local date, as saved: YYYY-MM-DD. */
export const localDay = (now: Date = new Date()): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** A saved date more than a day after `today`: the clock was wrong then, so it must not hold a heart back. */
export function aheadOfTime(date: string, today: string): boolean {
  const [y, m, d] = today.split('-').map(Number);
  return date > localDay(new Date(y, m - 1, d + 1));
}

/** Higher hearts, turns and dates win (a date from a wrong clock gives way to a real one); a yes stays a yes; a job still on its turn is never dropped. */
export function mergeFriendship(next: unknown, prev: unknown, today = localDay()): Friendship | undefined {
  const a = friendState(next), b = friendState(prev);
  const out = friendState({});
  for (const who of FOLK) {
    const hearts = Math.max(a.hearts[who] ?? 0, b.hearts[who] ?? 0);
    if (hearts) out.hearts[who] = hearts;
    const turn = Math.max(a.turn[who] ?? 0, b.turn[who] ?? 0);
    if (turn) out.turn[who] = turn;
    if (a.gifts[who] || b.gifts[who]) out.gifts[who] = true;
    if (a.traded[who] || b.traded[who]) out.traded[who] = true;
    const dates = [a.shared[who], b.shared[who]].filter((d): d is string => !!d).sort();
    const real = dates.filter(d => !aheadOfTime(d, today));
    if (dates.length) out.shared[who] = (real.length ? real : dates)[(real.length || dates.length) - 1];
  }
  const live = (j: SavedJob | undefined) => (j && j.at === (out.turn[j.who] ?? 0) ? j : undefined);
  const job = live(a.job) ?? live(b.job);
  if (job) {
    const same = [a.job, b.job].filter(j => j && j.who === job.who && j.at === job.at).map(j => j!.have);
    out.job = { ...job, have: Math.max(job.have, ...same) };
  }
  return cleanFriendship(out);
}
