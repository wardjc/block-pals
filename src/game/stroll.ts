import { isPlantBlock } from '../core/blocks';
import type { Rect } from '../core/houses';
import { canStep, findPath, isStandable, settleCell, type Cell } from '../core/pathfind';
import { distance, grow } from '../core/village';
import type { World } from '../core/world';
import { moveToward, nearestFree, pickTarget, type Walker } from './wander';

/** How far from the house (blocks, in x/z) a stroll may go. */
export const STROLL_RANGE = 8;
export const MAX_OUT = 2;
/** At most one path search in this many frames, for all villagers together. */
export const SEARCH_EVERY = 10;
/** He comes this close and they stop to face him. */
export const NOTICE = 6;
const SPEED = 1.2;
const SEARCH_NODES = 1200;
const VISIT_NODES = 4000;
/** Seconds: [shortest, longest]. */
const FIRST_REST: [number, number] = [15, 90];
const REST: [number, number] = [45, 120];
const TRIP: [number, number] = [20, 40];
const LOOK: [number, number] = [2, 6];
const RETRY = 5;

export interface Resident {
  id: string;
  /** The usual spot (feet cell) and the cell they face from it. */
  home: Cell;
  door: Cell;
  rect: Rect;
}

export interface StrollContext {
  player: { x: number; y: number; z: number };
  /** A menu or the like: nothing at all happens. */
  paused: boolean;
  /** Break bubble, puzzle or Pip's walk to the village: nobody goes out, and anyone out comes home. */
  quiet: boolean;
  /** A greeting or gift of theirs is waiting for him. */
  keepHome(id: string): boolean;
  /** A best friend: now and then they stroll over to him while he is in the village. */
  bestFriend?(id: string): boolean;
  village?: Rect;
}

/** How far a best friend may walk from home to say hello, and how often a stroll is such a visit. */
export const VISIT_RANGE = 40;
export const VISIT_CHANCE = 0.4;

export type StrollState = 'home' | 'out' | 'back';

export class Stroller implements Walker {
  x: number;
  y: number;
  z: number;
  heading: number;
  stuckFor = 0;
  state: StrollState = 'home';
  /** Blocks walked in the last update. */
  moved = 0;
  /** Seconds left of the rest at home, or of the look around while out. */
  wait = 0;
  trip = 0;
  path: Cell[] | null = null;
  /** Out to see him (a best friend only): they may go further, until they are home again. */
  visiting = false;
  /** Asked to go out now, whatever is waiting (tests). */
  sent = false;
  readonly cell: Cell;
  private readonly range: Rect;
  private readonly facing: number;

  constructor(private readonly world: World, readonly resident: Resident) {
    const [x, y, z] = resident.home;
    this.x = x + 0.5; this.y = y; this.z = z + 0.5;
    this.cell = [x, y, z];
    this.facing = Math.atan2(resident.door[0] - x, resident.door[2] - z);
    this.heading = this.facing;
    this.range = grow(resident.rect, STROLL_RANGE);
  }

  /** Resting on the usual spot, where nothing may be built (as before they strolled). */
  get atSpot(): boolean {
    const h = this.resident.home;
    return this.state === 'home' && this.cell[0] === h[0] && this.cell[1] === h[1] && this.cell[2] === h[2];
  }

  /** Where he could walk too, within range, and never onto a crop. */
  readonly allowed = (c: Cell): boolean =>
    distance(this.resident.rect, c[0], c[2]) <= (this.visiting ? VISIT_RANGE : STROLL_RANGE) && !isPlantBlock(this.world.get(c[0], c[1], c[2]));

  /** The usual spot, or the nearest free cell to it when he has built there. */
  goal(): Cell {
    const home = this.resident.home;
    if (isStandable(this.world, home) && this.allowed(home)) return home;
    const [x, y, z] = home;
    return nearestFree(this.world, this.range, this.allowed, x, y, z, undefined, null, { min: y - 2, max: y + 2 })
      ?? settleCell(this.world, home);
  }

  put([x, y, z]: Cell): void {
    this.x = x + 0.5; this.y = y; this.z = z + 0.5;
    this.path = null;
    this.sync();
  }

  sync(): void {
    this.cell[0] = Math.floor(this.x); this.cell[1] = this.y; this.cell[2] = Math.floor(this.z);
  }

  faceDoor(): void {
    this.heading = this.facing;
  }
}

/**
 * The neighbours' strolls: out of the door now and then, a potter nearby, and home again. Not solid,
 * never saved, never changes the world. Pure and DOM-free.
 */
export class VillageStroll {
  readonly strollers: Stroller[];
  /** Path searches made so far. */
  searches = 0;
  private sinceSearch = SEARCH_EVERY;

  constructor(private readonly world: World, residents: readonly Resident[], private readonly rng: () => number = Math.random) {
    this.strollers = residents.map(r => new Stroller(world, r));
    for (const s of this.strollers) s.wait = this.between(FIRST_REST);
  }

  /** Ends this one's rest now (tests). */
  send(id: string): void {
    const s = this.strollers.find(o => o.resident.id === id);
    if (s) { s.wait = 0; s.sent = true; }
  }

  update(dt: number, ctx: StrollContext): void {
    for (const s of this.strollers) s.moved = 0;
    if (ctx.paused) return;
    this.sinceSearch++;
    for (const s of this.strollers) this.step(s, dt, ctx);
  }

  private between([lo, hi]: [number, number]): number {
    return lo + this.rng() * (hi - lo);
  }

  private step(s: Stroller, dt: number, ctx: StrollContext): void {
    // He built where they stand (or dug from under them): a gentle hop to the nearest free cell near home.
    if (!isStandable(this.world, s.cell)) {
      s.put(s.goal());
      if (s.state !== 'home') s.state = 'back';
      s.wait = 0;
    }
    const p = ctx.player;
    const dx = p.x - s.x, dz = p.z - s.z;
    if (Math.hypot(dx, dz) <= NOTICE && Math.abs(p.y - s.y) <= 3) {
      s.heading = Math.atan2(dx, dz);
      return;
    }
    const stayIn = ctx.quiet || (!s.sent && ctx.keepHome(s.resident.id));
    if (s.state === 'out' && (stayIn || (s.trip -= dt) <= 0)) {
      s.state = 'back';
      s.path = null;
      s.wait = 0;
    }
    if (s.path?.length) { this.walk(s, dt); return; }
    if (s.state === 'home') s.faceDoor();
    if ((s.wait -= dt) > 0) return;
    if (s.state === 'home') this.leave(s, stayIn, ctx);
    else if (s.state === 'out') this.wanderOn(s);
    else this.goHome(s);
  }

  private leave(s: Stroller, stayIn: boolean, ctx: StrollContext): void {
    if (stayIn) return;
    const goal = s.goal();
    if (s.cell.join() !== goal.join()) {
      if (this.strollers.filter(o => o.state !== 'home').length >= MAX_OUT) return;
      s.state = 'back'; // left somewhere else by a hop: walk back first
      return;
    }
    if (this.strollers.filter(o => o.state !== 'home').length >= MAX_OUT || this.sinceSearch < SEARCH_EVERY) return;
    if (this.visit(s, ctx) || this.plan(s, this.target(s))) {
      s.state = 'out';
      s.trip = this.between(TRIP);
    } else {
      s.wait = RETRY; // walled in, perhaps
    }
  }

  /** A best friend walks over to where he is, if he is about the village. */
  private visit(s: Stroller, ctx: StrollContext): boolean {
    const v = ctx.village;
    const p = ctx.player;
    if (!v || !ctx.bestFriend?.(s.resident.id) || distance(v, Math.floor(p.x), Math.floor(p.z)) > 0 || this.rng() >= VISIT_CHANCE) return false;
    s.visiting = true;
    for (let i = 0; i < 8; i++) {
      const angle = this.rng() * Math.PI * 2;
      const c: Cell = [Math.floor(p.x + Math.sin(angle) * 3), Math.floor(p.y + 0.01), Math.floor(p.z + Math.cos(angle) * 3)];
      if (s.allowed(c) && isStandable(this.world, c)) {
        if (this.plan(s, c, VISIT_NODES)) return true;
        break; // one search a time: he may be walled in
      }
    }
    s.visiting = false;
    return false;
  }

  private wanderOn(s: Stroller): void {
    if (this.sinceSearch < SEARCH_EVERY) return;
    if (!this.plan(s, this.target(s))) s.wait = RETRY;
  }

  private goHome(s: Stroller): void {
    const goal = s.goal();
    if (s.cell.join() === goal.join()) {
      s.state = 'home';
      s.sent = false;
      s.visiting = false;
      s.wait = this.between(REST);
      s.faceDoor();
      return;
    }
    if (this.sinceSearch < SEARCH_EVERY) return;
    if (!this.plan(s, goal)) s.wait = RETRY; // the way is blocked: stay, and try again
  }

  /** Somewhere outside the house, on this level or a step from it. */
  private target(s: Stroller): Cell | null {
    const outside = (c: Cell): boolean => s.allowed(c) && distance(s.resident.rect, c[0], c[2]) > 0;
    const t = pickTarget(s, this.world, this.rng, outside, 3, 12);
    if (!t) return null;
    const x = Math.floor(t.x), z = Math.floor(t.z);
    for (const dy of [0, 1, -1]) {
      const c: Cell = [x, s.y + dy, z];
      if (outside(c) && isStandable(this.world, c)) return c;
    }
    return null;
  }

  private plan(s: Stroller, to: Cell | null, nodes = SEARCH_NODES): boolean {
    if (!to) return false;
    this.sinceSearch = 0;
    this.searches++;
    const path = findPath(this.world, s.cell, to, nodes, s.allowed);
    if (!path) return false;
    // Start from the middle of this cell, so the first step never cuts a corner.
    s.path = [[...s.cell], ...path];
    return true;
  }

  private walk(s: Stroller, dt: number): void {
    const next = s.path![0];
    const x = next[0] + 0.5, z = next[2] + 0.5;
    const before = { x: s.x, z: s.z };
    const result = moveToward(s, this.world, s.allowed, x, z, SPEED, dt);
    if (result === 'arrived') {
      const here = s.cell[0] === next[0] && s.cell[2] === next[2];
      if (here ? s.cell[1] === next[1] : canStep(this.world, s.cell, next, s.allowed)) {
        s.x = x; s.y = next[1]; s.z = z;
        s.path!.shift();
        if (s.path!.length === 0) {
          s.path = null;
          if (s.state === 'out') s.wait = this.between(LOOK);
        }
      } else {
        s.path = null;
        s.wait = 1;
      }
    } else if (result === 'blocked') {
      s.path = null; // he has built in the way: think again shortly
      s.wait = 1;
    }
    s.moved = Math.hypot(s.x - before.x, s.z - before.z);
    s.sync();
  }
}
