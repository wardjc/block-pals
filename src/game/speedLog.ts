/**
 * How smoothly the last half minute of play ran, kept separately for each place, for the grown-ups' menu.
 * Only numbers about drawing; nothing leaves the tablet and none of it is part of the saved game. It is kept
 * for the session, because going through the arch reloads the page.
 */
export type SpeedPlace = 'home' | 'islands' | 'town';
export const SPEED_PLACES: readonly SpeedPlace[] = ['home', 'islands', 'town'];
export const SPEED_KEY = 'blockpals.speed.v1';
/** Seconds of play kept for each place. */
export const SPEED_SECONDS = 30;
/** A frame longer than this looks like a jerk. */
export const JERK_MS = 100;
/** Longer than this is the tablet being away, not the game being slow. */
const AWAY_MS = 1000;

export interface SpeedFrame {
  /** Time since the frame before. */
  frameMs: number;
  /** The part of it spent in the game's own code. */
  workMs: number;
  triangles: number;
  draws: number;
  view: number;
}

export interface SpeedReport {
  seconds: number;
  fps: number;
  jerks: number;
  worstMs: number;
  workMs: number;
  triangles: number;
  draws: number;
  view: number;
}

/** One second of play: frames, time, jerks, worst frame, then the sums of work, triangles, draws and view. */
type Bucket = [number, number, number, number, number, number, number, number];
const EMPTY = (): Bucket => [0, 0, 0, 0, 0, 0, 0, 0];

const isBucket = (b: unknown): b is Bucket =>
  Array.isArray(b) && b.length === 8 && b.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0) && b[0] > 0 && b[1] > 0;

export class SpeedLog {
  private readonly kept: Record<SpeedPlace, Bucket[]> = { home: [], islands: [], town: [] };
  private readonly filling: Record<SpeedPlace, Bucket> = { home: EMPTY(), islands: EMPTY(), town: EMPTY() };
  private skipNext = true;

  constructor(private readonly storage: Storage | null) {
    try {
      const raw = JSON.parse(storage?.getItem(SPEED_KEY) ?? 'null') as Record<string, unknown> | null;
      for (const place of SPEED_PLACES) {
        const list = raw?.[place];
        if (Array.isArray(list)) this.kept[place] = list.filter(isBucket).slice(-SPEED_SECONDS);
      }
    } catch { /* damaged or blocked: start empty */ }
  }

  /** Play stopped (a menu, loading): the next frame spans the gap, so it is not counted. */
  pause(): void {
    this.skipNext = true;
  }

  frame(place: SpeedPlace, f: SpeedFrame): void {
    if (this.skipNext || !(f.frameMs > 0) || f.frameMs > AWAY_MS) {
      this.skipNext = false;
      return;
    }
    const b = this.filling[place];
    b[0]++;
    b[1] += f.frameMs;
    if (f.frameMs > JERK_MS) b[2]++;
    b[3] = Math.max(b[3], f.frameMs);
    b[4] += f.workMs;
    b[5] += f.triangles;
    b[6] += f.draws;
    b[7] += f.view;
    if (b[1] < 1000) return;
    this.kept[place].push(b);
    if (this.kept[place].length > SPEED_SECONDS) this.kept[place].shift();
    this.filling[place] = EMPTY();
  }

  /** Null until there is a second of play to go on. */
  report(place: SpeedPlace): SpeedReport | null {
    const list = this.kept[place];
    if (list.length === 0) return null;
    const sum = (i: number): number => list.reduce((n, b) => n + b[i], 0);
    const frames = sum(0), ms = sum(1);
    return {
      seconds: Math.round(ms / 1000),
      fps: (frames * 1000) / ms,
      jerks: sum(2),
      worstMs: Math.max(...list.map(b => b[3])),
      workMs: sum(4) / frames,
      triangles: sum(5) / frames,
      draws: sum(6) / frames,
      view: sum(7) / frames,
    };
  }

  save(): void {
    try { this.storage?.setItem(SPEED_KEY, JSON.stringify(this.kept)); } catch { /* full or blocked: this page still has it */ }
  }
}
