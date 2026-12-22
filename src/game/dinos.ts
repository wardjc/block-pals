import { BlockId } from '../core/blocks';
import { insideRect, nearestFree, stepWander, type Walker } from './wander';
import { isStandable, type Cell } from '../core/pathfind';
import type { SkyLayout } from '../core/sky';
import type { World } from '../core/world';
import { DINO_KINDS, DINO_VARIANTS, type DinoKind, type DinoState } from '../render/dinos';

export type { DinoKind, DinoState };

/**
 * The friendly dinosaurs of the sky islands: slow, round, never chasing. Each lives on its own island
 * (never a bridge, the cloud steps, the arrival area, an edge or a block), steps aside for him, settles
 * to the nearest free cell if the ground under it is dug or built on, and can be petted. Pure and
 * DOM-free; not saved (they start at their spawns every visit).
 */
export interface Dino extends Walker {
  id: number;
  kind: DinoKind;
  variant: number;
  island: number;
  state: DinoState;
}

export interface DinoContext {
  world: World;
  /** His position, when he is in the sky: they give him room. */
  player: { x: number; y: number; z: number } | null;
  dt: number;
}

export type DinoEvent = { type: 'pet'; id: number; kind: DinoKind };

export const MAX_DINOS = 8;
export const DINO_SPEED = 0.6;
export const PET_COOLDOWN_SECONDS = 1.5;
export const HAPPY_SECONDS = 1.2;
/** How close he may come before a dinosaur drifts away (it never goes towards him). */
export const PERSONAL_SPACE = 2.5;

const REST: [number, number] = [3, 9];

interface Brain { target: { x: number; z: number } | null; rest: number; happy: number; cooldown: number; spawn: Cell }

export class DinoHerd {
  readonly dinos: Dino[] = [];
  private readonly brains: Brain[] = [];
  private readonly islands: Array<{ cx: number; cz: number; r: number; roam: { x0: number; z0: number; x1: number; z1: number } }>;
  private readonly clear: SkyLayout['clear'];
  private readonly events: DinoEvent[] = [];
  private readonly occupied = new Set<number>();
  private sizeX = 128;

  constructor(layout: SkyLayout, private readonly rng: () => number) {
    this.clear = layout.clear;
    this.islands = layout.islands.map(i => {
      const r = i.radius * 1.12 + 1;
      return { cx: i.centre[0], cz: i.centre[2], r, roam: { x0: Math.floor(i.centre[0] - r), z0: Math.floor(i.centre[2] - r), x1: Math.ceil(i.centre[0] + r), z1: Math.ceil(i.centre[2] + r) } };
    });
    // One from each island first, then the rest, at most MAX_DINOS.
    const byIsland: Cell[][] = this.islands.map(() => []);
    for (const s of layout.dinoSpawns) byIsland[this.islandOf(s[0], s[2])].push(s);
    const chosen: Array<{ cell: Cell; island: number }> = [];
    for (let round = 0; chosen.length < MAX_DINOS; round++) {
      let any = false;
      byIsland.forEach((list, island) => {
        if (round < list.length && chosen.length < MAX_DINOS) { chosen.push({ cell: list[round], island }); any = true; }
      });
      if (!any) break;
    }
    const first = Math.floor(rng() * DINO_KINDS.length);
    chosen.forEach(({ cell, island }, n) => {
      this.dinos.push({
        id: n, kind: DINO_KINDS[(first + n) % DINO_KINDS.length], variant: Math.floor(rng() * DINO_VARIANTS),
        x: cell[0] + 0.5, y: cell[1], z: cell[2] + 0.5, heading: rng() * Math.PI * 2 - Math.PI, stuckFor: 0, island, state: 'idle',
      });
      this.brains.push({ target: null, rest: REST[0] + rng() * (REST[1] - REST[0]), happy: 0, cooldown: 0, spawn: cell });
    });
  }

  private islandOf(x: number, z: number): number {
    let best = 0, score = Infinity;
    this.islands.forEach((i, k) => { const d = Math.hypot(x - i.cx, z - i.cz) / i.r; if (d < score) { score = d; best = k; } });
    return best;
  }

  /** The blocks they may not stand on: bridges, the steps and the floor are cloud; the arrival area is kept free. */
  private placeOk(world: World, island: number, c: Cell): boolean {
    const isl = this.islands[island];
    if (Math.hypot(c[0] + 0.5 - isl.cx, c[2] + 0.5 - isl.cz) > isl.r) return false;
    const support = world.get(c[0], c[1] - 1, c[2]);
    if (support === BlockId.Cloud || support === BlockId.CloudFloor) return false;
    const k = this.clear;
    return !(c[0] >= k.x0 - 2 && c[0] <= k.x1 + 2 && c[2] >= k.z0 - 2 && c[2] <= k.z1 + 2);
  }

  private key(c: Cell): number { return c[0] + this.sizeX * (c[2] + 1024 * c[1]); }

  update(ctx: DinoContext): DinoEvent[] {
    const { world, player, dt } = ctx;
    this.sizeX = world.sizeX;
    this.occupied.clear();
    for (const d of this.dinos) this.occupied.add(this.key([Math.floor(d.x), d.y, Math.floor(d.z)]));
    this.dinos.forEach((d, n) => {
      const b = this.brains[n];
      const own: Cell = [Math.floor(d.x), d.y, Math.floor(d.z)];
      this.occupied.delete(this.key(own));
      const isl = this.islands[d.island];
      const free = (c: Cell): boolean => this.placeOk(world, d.island, c) && !this.occupied.has(this.key(c)) && !(player && Math.hypot(c[0] + 0.5 - player.x, c[2] + 0.5 - player.z) < 1.5);
      b.cooldown = Math.max(0, b.cooldown - dt);
      b.happy = Math.max(0, b.happy - dt);
      // Dug or built on: settle to the nearest free standable cell on this island.
      if (!isStandable(world, own) || !this.placeOk(world, d.island, own)) {
        const c = nearestFree(world, isl.roam, free, d.x, d.y, d.z, d) ?? nearestFree(world, isl.roam, c2 => !this.occupied.has(this.key(c2)) && this.placeOk(world, d.island, c2), b.spawn[0], b.spawn[1], b.spawn[2]);
        if (c) { d.x = c[0] + 0.5; d.y = c[1]; d.z = c[2] + 0.5; d.stuckFor = 0; b.target = null; }
      }
      const now: Cell = [Math.floor(d.x), d.y, Math.floor(d.z)];
      if (b.happy > 0) { d.state = 'happy'; this.occupied.add(this.key(now)); return; }
      // He comes close: drift gently away, never towards him.
      if (player && Math.hypot(d.x - player.x, d.z - player.z) < PERSONAL_SPACE && Math.abs(player.y - d.y) < 4) {
        const dx = d.x - player.x, dz = d.z - player.z, len = Math.hypot(dx, dz) || 1;
        const tx = d.x + (dx / len) * 3, tz = d.z + (dz / len) * 3;
        const cell: Cell = [Math.floor(tx), d.y, Math.floor(tz)];
        b.target = isStandable(world, cell) && free(cell) ? { x: cell[0] + 0.5, z: cell[2] + 0.5 } : b.target;
        b.rest = 0;
      }
      if (b.rest > 0 && !b.target) {
        b.rest -= dt;
        d.state = 'idle';
      } else {
        const r = stepWander(d, b.target, {
          roam: isl.roam, speed: DINO_SPEED, hop: [2, 6], blocked: c => !free(c),
          allow: (_f, t) => !(player && Math.hypot(t.x - player.x, t.z - player.z) < 1.2),
        }, world, this.rng, dt);
        b.target = r.target;
        d.state = r.moved ? 'walk' : 'idle';
        if (!b.target && !r.moved) b.rest = REST[0] + this.rng() * (REST[1] - REST[0]);
      }
      this.occupied.add(this.key([Math.floor(d.x), d.y, Math.floor(d.z)]));
      if (!insideRect(isl.roam, Math.floor(d.x), Math.floor(d.z))) { d.x = b.spawn[0] + 0.5; d.y = b.spawn[1]; d.z = b.spawn[2] + 0.5; }
    });
    const out = this.events.splice(0);
    return out;
  }

  /** A pat: one 'pet' event (delivered by the next update) and a short happy state; false inside the cooldown. */
  pet(id: number): boolean {
    const d = this.dinos[id];
    const b = this.brains[id];
    if (!d || !b || b.cooldown > 0) return false;
    b.cooldown = PET_COOLDOWN_SECONDS;
    b.happy = HAPPY_SECONDS;
    b.target = null;
    d.state = 'happy';
    this.events.push({ type: 'pet', id, kind: d.kind });
    return true;
  }

  /** Cells (feet) the dinosaurs stand in, so nothing is built into one. */
  occupiedCells(): Cell[] {
    return this.dinos.map(d => [Math.floor(d.x), d.y, Math.floor(d.z)] as Cell);
  }
}
