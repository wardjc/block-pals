import { BLOCKS, BlockId } from './blocks';
import type { Cell } from './pathfind';
import type { World } from './world';

/**
 * Flowing water, worked out from the springs and the blocks and never saved: this reads the world
 * and never writes to it, so a wet cell is still air to building, walking and saving.
 */

/** A stream runs this far on the level before it stops (it starts afresh after each fall). */
export const SPREAD = 4;
export const SPRING_CAP = 160;
/** Springs past this many (counted in world order) are still puddles. */
export const MAX_SPRINGS = 24;

export interface WetCell {
  x: number;
  y: number;
  z: number;
  /** Nothing under it: the water here is on its way down. */
  falling: boolean;
  /** Water comes into it from the cell above. */
  fed: boolean;
}

const SIDES: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const open = (id: BlockId): boolean => id === BlockId.Air || id === BlockId.Spring;
const indexOf = (w: World, x: number, y: number, z: number): number => x + w.sizeX * (z + w.sizeZ * y);

/** The cells one spring wets, the spring's own first: down through air, else out on a solid floor. */
export function flowFrom(world: World, [sx, sy, sz]: Cell): WetCell[] {
  const out: WetCell[] = [];
  /** Level steps left from each wet cell, by cell index. */
  const reach = new Map<number, number>();
  const at = new Map<number, WetCell>();
  const queue: WetCell[] = [];
  const add = (x: number, y: number, z: number, left: number, fed: boolean): void => {
    const key = indexOf(world, x, y, z);
    const had = at.get(key);
    if (!had) {
      if (out.length >= SPRING_CAP) return;
      const cell: WetCell = { x, y, z, falling: y > 0 && open(world.get(x, y - 1, z)), fed };
      at.set(key, cell);
      reach.set(key, left);
      out.push(cell);
      queue.push(cell);
      return;
    }
    if (fed) had.fed = true;
    if (left > reach.get(key)!) {
      reach.set(key, left);
      queue.push(had);
    }
  };
  add(sx, sy, sz, SPREAD, false);
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    if (c.falling) {
      add(c.x, c.y - 1, c.z, SPREAD, true);
      continue;
    }
    const below = world.get(c.x, c.y - 1, c.z);
    // Water sits still on a plant or in a pond, and a fall ends on the sky's cloud floor.
    if (!BLOCKS[below].solid || (c.fed && below === BlockId.CloudFloor)) continue;
    const left = reach.get(indexOf(world, c.x, c.y, c.z))!;
    if (left === 0) continue;
    for (const [dx, dz] of SIDES) {
      const x = c.x + dx, z = c.z + dz;
      if (world.inBounds(x, c.y, z) && open(world.get(x, c.y, z))) add(x, c.y, z, left - 1, false);
    }
  }
  return out;
}

interface Source {
  cell: Cell;
  flow: WetCell[];
  flowing: boolean;
  /** The flow's box, one cell wider: only a change inside it can alter the flow. */
  min: Cell;
  max: Cell;
}

/** Longest wait, in updates, before the water is redrawn while he keeps changing blocks beside it (about half a second). */
export const JOIN_AFTER = 30;

/**
 * Every spring in one world and the water they make. It watches the world; `update` reworks at most
 * one spring at a time, so it can be called every frame.
 */
export class Streams {
  private readonly sources = new Map<number, Source>();
  private readonly dirty = new Set<number>();
  private wet = new Map<number, WetCell>();
  private stale = false;
  /** Goes up whenever the water changes: the picture is rebuilt then and only then. */
  version = 0;
  readonly stop: () => void;

  constructor(private readonly world: World) {
    const cells = world.buffer;
    const layer = world.sizeX * world.sizeZ;
    for (let i = cells.indexOf(BlockId.Spring); i >= 0; i = cells.indexOf(BlockId.Spring, i + 1)) {
      const y = Math.floor(i / layer), rest = i - y * layer;
      this.addSource(i, [rest % world.sizeX, y, Math.floor(rest / world.sizeX)]);
    }
    this.rank();
    this.flush();
    this.stop = world.onChange((x, y, z) => this.changed(x, y, z));
  }

  private addSource(key: number, cell: Cell): void {
    this.sources.set(key, { cell, flow: [], flowing: false, min: cell, max: cell });
    this.dirty.add(key);
  }

  /** The first MAX_SPRINGS in world order flow, whenever they were poured. */
  private rank(): void {
    const keys = [...this.sources.keys()].sort((a, b) => a - b);
    keys.forEach((key, i) => {
      const source = this.sources.get(key)!;
      const flowing = i < MAX_SPRINGS;
      if (source.flowing === flowing) return;
      source.flowing = flowing;
      this.dirty.add(key);
    });
  }

  private changed(x: number, y: number, z: number): void {
    for (const [key, s] of this.sources) {
      if (x >= s.min[0] && x <= s.max[0] && y >= s.min[1] && y <= s.max[1] && z >= s.min[2] && z <= s.max[2]) this.dirty.add(key);
    }
    const key = indexOf(this.world, x, y, z);
    const spring = this.world.get(x, y, z) === BlockId.Spring;
    if (spring === this.sources.has(key)) return;
    if (spring) this.addSource(key, [x, y, z]);
    else {
      this.sources.delete(key);
      this.dirty.delete(key);
      this.stale = true;
    }
    this.rank();
  }

  private work(source: Source): void {
    const [x, y, z] = source.cell;
    source.flow = source.flowing ? flowFrom(this.world, source.cell) : [{ x, y, z, falling: false, fed: false }];
    const min: Cell = [x, y, z], max: Cell = [x, y, z];
    for (const c of source.flow) {
      min[0] = Math.min(min[0], c.x); min[1] = Math.min(min[1], c.y); min[2] = Math.min(min[2], c.z);
      max[0] = Math.max(max[0], c.x); max[1] = Math.max(max[1], c.y); max[2] = Math.max(max[2], c.z);
    }
    source.min = [min[0] - 1, min[1] - 1, min[2] - 1];
    source.max = [max[0] + 1, max[1] + 1, max[2] + 1];
    this.stale = true;
  }

  /** Updates since the water last changed with springs still waiting. */
  private held = 0;

  private join(): void {
    const wet = new Map<number, WetCell>();
    for (const source of this.sources.values()) {
      for (const c of source.flow) {
        const key = indexOf(this.world, c.x, c.y, c.z);
        const had = wet.get(key);
        if (!had) wet.set(key, c);
        else if (c.fed && !had.fed) wet.set(key, { ...had, fed: true });
      }
    }
    this.wet = wet;
    this.stale = false;
    this.held = 0;
    this.version++;
  }

  /** Springs still waiting to be worked out. */
  get pending(): number {
    return this.dirty.size;
  }

  get springs(): number {
    return this.sources.size;
  }

  /**
   * At most one spring's work. True when the water changed: once every waiting spring is worked out, so one dug
   * block redraws the water once, but never later than JOIN_AFTER calls while he keeps digging.
   */
  update(): boolean {
    const key: number | undefined = this.dirty.values().next().value;
    if (key !== undefined) {
      this.dirty.delete(key);
      this.work(this.sources.get(key)!);
    }
    if (!this.stale || (this.dirty.size > 0 && ++this.held < JOIN_AFTER)) return false;
    this.join();
    return true;
  }

  /** Everything at once (loading and tests). */
  flush(): void {
    for (const key of this.dirty) this.work(this.sources.get(key)!);
    this.dirty.clear();
    if (this.stale) this.join();
  }

  cells(): IterableIterator<WetCell> {
    return this.wet.values();
  }

  at(x: number, y: number, z: number): WetCell | undefined {
    return this.world.inBounds(x, y, z) ? this.wet.get(indexOf(this.world, x, y, z)) : undefined;
  }

  /** A plant here has water within 2 cells, on its own level or the next one. */
  watered([x, y, z]: Cell): boolean {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) if (this.at(x + dx, y + dy, z + dz)) return true;
      }
    }
    return false;
  }

  /** Distance from a point to the nearest wet cell's middle; Infinity with no water. */
  nearest(p: { x: number; y: number; z: number }): number {
    let best = Infinity;
    for (const c of this.wet.values()) best = Math.min(best, Math.hypot(c.x + 0.5 - p.x, c.y - p.y, c.z + 0.5 - p.z));
    return best;
  }
}

/** A stream's picture is this high on the level. */
export const SHALLOW = 0.25;
const RAY_STEP = 0.05;

/**
 * The first water a ray reaches before anything else: pond water or a spring anywhere in its cell,
 * a level stream only as low as it is drawn. Null when a block (or a plant) comes first. The cell the ray
 * starts in is ignored, as for blocks: the camera may sit in a leaf or a waterfall.
 */
export function waterAlong(
  world: World, streams: Streams, origin: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, far: number,
): Cell | null {
  const sx = Math.floor(origin.x), sy = Math.floor(origin.y), sz = Math.floor(origin.z);
  for (let t = 0; t <= far; t += RAY_STEP) {
    const px = origin.x + dir.x * t, py = origin.y + dir.y * t, pz = origin.z + dir.z * t;
    const x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz);
    if (!world.inBounds(x, y, z) || (x === sx && y === sy && z === sz)) continue;
    const id = world.get(x, y, z);
    if (id === BlockId.Water || id === BlockId.Spring) return [x, y, z];
    if (id !== BlockId.Air) return null;
    const wet = streams.at(x, y, z);
    if (wet && ((wet.falling && wet.fed) || py - y <= SHALLOW + 0.1)) return [x, y, z];
  }
  return null;
}
