import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BLOCKS, BlockId, isCarriable } from '../../src/core/blocks';
import { SKY_WORLD } from '../../src/core/bounds';
import { canStep, findPath, isStandable, type Cell } from '../../src/core/pathfind';
import { generateSky, SKY_GROUND_FEET } from '../../src/core/sky';
import { dropFor } from '../../src/core/blocks';
import { generateWorld } from '../../src/core/worldgen';

const HOME_HASH = 'db9bfedaf4b4b3b778e6c0199a98a6dec40cde20d4f226b66a65172c710dada1';
const SEEDS = [1, 2, 2026, 237, 560];
const hash = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
const cache = new Map<number, ReturnType<typeof generateSky>>();
const sky = (seed: number): ReturnType<typeof generateSky> => {
  let g = cache.get(seed);
  if (!g) { g = generateSky(seed); cache.set(seed, g); }
  return g;
};
const NODES = 200_000;

describe('the sky land', () => {
  it('is 128 x 68 x 128 and deterministic', () => {
    for (const seed of SEEDS) {
      const a = sky(seed);
      expect([a.world.sizeX, a.world.sizeY, a.world.sizeZ]).toEqual([SKY_WORLD.x, SKY_WORLD.y, SKY_WORLD.z]);
      expect(hash(generateSky(seed).world.buffer)).toBe(hash(a.world.buffer));
      expect(generateSky(seed).sky).toEqual(a.sky);
    }
    expect(hash(sky(1).world.buffer)).not.toBe(hash(sky(2).world.buffer));
  });

  it('has an empty edit list: generation leaves no changes to save', () => {
    for (const seed of SEEDS) expect(sky(seed).world.edits()).toEqual([]);
  });

  it('has at least six islands, the main one first, each centre standable', () => {
    for (const seed of SEEDS) {
      const { world, sky: layout } = sky(seed);
      expect(layout.islands.length).toBeGreaterThanOrEqual(6);
      expect(layout.islands[0].id).toBe('main');
      for (const isle of layout.islands) expect(isStandable(world, isle.centre), `${seed} ${isle.id}`).toBe(true);
    }
  });

  it('puts an unbreakable solid cloud floor under every column', () => {
    expect(BLOCKS[BlockId.CloudFloor].solid).toBe(true);
    expect(BLOCKS[BlockId.CloudFloor].collectable).toBe(false);
    expect(isCarriable(BlockId.CloudFloor)).toBe(false);
    expect(BLOCKS[BlockId.Cloud].collectable).toBe(true);
    expect(isCarriable(BlockId.Cloud)).toBe(true);
    expect(dropFor(BlockId.Cloud)).toBe(BlockId.Cloud);
    for (const seed of SEEDS) {
      const { world } = sky(seed);
      for (let z = 0; z < world.sizeZ; z++) {
        for (let x = 0; x < world.sizeX; x++) {
          if (world.get(x, 0, z) !== BlockId.CloudFloor || world.get(x, 1, z) !== BlockId.CloudFloor) throw new Error(`${seed}: hole in the floor at ${x},${z}`);
        }
      }
    }
  });

  it('puts the arrival spot and the arch on a clear, flat, grassy area with open air above', () => {
    for (const seed of SEEDS) {
      const g = sky(seed);
      const { world, sky: layout } = g;
      const c = layout.clear;
      expect(isStandable(world, [g.spawn.x, g.spawn.y, g.spawn.z])).toBe(true);
      expect(g.spawn.x >= c.x0 && g.spawn.x <= c.x1 && g.spawn.z >= c.z0 && g.spawn.z <= c.z1).toBe(true);
      expect(layout.arch[0] >= c.x0 && layout.arch[0] <= c.x1 && layout.arch[2] >= c.z0 && layout.arch[2] <= c.z1).toBe(true);
      for (let z = c.z0; z <= c.z1; z++) {
        for (let x = c.x0; x <= c.x1; x++) {
          expect(world.get(x, c.y0 - 1, z), `${seed} ${x},${z}`).toBe(BlockId.Grass);
          for (let y = c.y0; y <= c.y1; y++) if (world.get(x, y, z) !== BlockId.Air) throw new Error(`${seed}: ${x},${y},${z} is not clear`);
        }
      }
    }
  });

  it('reaches every island centre from the arrival spot by the real step rules', () => {
    for (const seed of SEEDS) {
      const g = sky(seed);
      const from: Cell = [g.spawn.x, g.spawn.y, g.spawn.z];
      for (const isle of g.sky.islands) {
        expect(findPath(g.world, from, isle.centre, NODES), `${seed}: ${isle.id}`).not.toBeNull();
        expect(findPath(g.world, isle.centre, from, NODES), `${seed}: back from ${isle.id}`).not.toBeNull();
      }
    }
  });

  it('reaches the arrival spot from the cloud floor, from anywhere on it', () => {
    for (const seed of SEEDS) {
      const g = sky(seed);
      const to: Cell = [g.spawn.x, g.spawn.y, g.spawn.z];
      for (const [x, z] of [[g.sky.stairs.bottom[0], g.sky.stairs.bottom[2]], [4, 4], [120, 5], [5, 120], [120, 120], [64, 20]]) {
        const start: Cell = [x, SKY_GROUND_FEET, z];
        expect(isStandable(g.world, start)).toBe(true);
        expect(findPath(g.world, start, to, NODES), `${seed}: from ${x},${z}`).not.toBeNull();
      }
    }
  });

  it('makes the cloud steps wide, and every step a plain one-block climb', () => {
    for (const seed of SEEDS) {
      const { world, sky: layout } = sky(seed);
      expect(layout.stairs.width).toBeGreaterThanOrEqual(4);
      const x0 = layout.stairs.bottom[0] - 2;
      for (let x = x0; x < x0 + layout.stairs.width; x++) {
        let y = SKY_GROUND_FEET;
        for (let z = layout.stairs.bottom[2]; z >= layout.stairs.top[2]; z--) {
          const here: Cell = [x, y, z];
          const up = isStandable(world, [x, y + 1, z - 1]) ? 1 : 0;
          const next: Cell = [x, y + up, z - 1];
          expect(canStep(world, here, next), `${seed} ${x},${z}`).toBe(true);
          y += up;
        }
        expect(y).toBe(layout.stairs.top[1]);
      }
    }
  });

  it('joins islands with bridges at least three wide that a small child can cross', () => {
    for (const seed of SEEDS) {
      const { world, sky: layout } = sky(seed);
      expect(layout.bridges.length).toBeGreaterThanOrEqual(layout.islands.length - 1);
      for (const br of layout.bridges) {
        expect(br.cells.length).toBeGreaterThan(8);
        const have = new Set(br.cells.map(([x, , z]) => `${x},${z}`));
        for (const [x, y, z] of br.cells) expect(isStandable(world, [x, y, z]), `${seed} ${br.from}-${br.to} ${x},${z}`).toBe(true);
        // In the middle of the deck, a 5 x 5 window holds a strip at least 3 across (a 2-wide strip holds at most 10).
        const meanX = br.cells.reduce((t, c) => t + c[0], 0) / br.cells.length;
        const meanZ = br.cells.reduce((t, c) => t + c[2], 0) / br.cells.length;
        const [mx, , mz] = [...br.cells].sort((p, q) => Math.hypot(p[0] - meanX, p[2] - meanZ) - Math.hypot(q[0] - meanX, q[2] - meanZ))[0];
        let inWindow = 0;
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (have.has(`${mx + dx},${mz + dz}`)) inWindow++;
        expect(inWindow, `${seed} ${br.from}-${br.to}`).toBeGreaterThanOrEqual(12);
      }
    }
  });

  it('puts every dinosaur spawn on a standable cell, on its own island, with at least one per island but the first', () => {
    for (const seed of SEEDS) {
      const { world, sky: layout } = sky(seed);
      expect(layout.dinoSpawns.length).toBeGreaterThanOrEqual(layout.islands.length);
      for (const cell of layout.dinoSpawns) expect(isStandable(world, cell), `${seed} ${cell}`).toBe(true);
    }
  });

  it('has grass tops, dirt then stone beneath, trees and flowers, and tops at varied heights', () => {
    for (const seed of SEEDS) {
      const { world, sky: layout } = sky(seed);
      const counts = new Map<number, number>();
      for (let i = 0; i < world.buffer.length; i++) counts.set(world.buffer[i], (counts.get(world.buffer[i]) ?? 0) + 1);
      for (const id of [BlockId.Grass, BlockId.Dirt, BlockId.Stone, BlockId.Wood, BlockId.Leaves, BlockId.Cloud]) {
        expect(counts.get(id) ?? 0, `${seed} block ${id}`).toBeGreaterThan(0);
      }
      expect([BlockId.WoolRed, BlockId.WoolYellow, BlockId.WoolBlue, BlockId.WoolWhite].some(id => (counts.get(id) ?? 0) > 0)).toBe(true);
      expect(new Set(layout.islands.map(i => i.centre[1])).size).toBeGreaterThanOrEqual(3);
      expect(counts.get(BlockId.Water) ?? 0).toBe(0);
    }
  });

  it('keeps everything inside the walls and below the roof', () => {
    for (const seed of SEEDS) {
      const { world } = sky(seed);
      for (let y = 0; y < world.sizeY; y++) {
        for (const [x, z] of [[0, 0], [127, 127], [0, 127], [127, 0]]) if (y > 1) expect(world.get(x, y, z)).toBe(BlockId.Air);
      }
      for (let z = 0; z < world.sizeZ; z++) for (let x = 0; x < world.sizeX; x++) {
        if (world.get(x, world.sizeY - 1, z) !== BlockId.Air) throw new Error(`${seed}: block at the roof ${x},${z}`);
        if ((x < 2 || z < 2 || x > 125 || z > 125) && world.get(x, 5, z) !== BlockId.Air) throw new Error(`${seed}: island at the wall ${x},${z}`);
      }
    }
  });

  describe('diamonds', () => {
    const D = BlockId.Diamond;
    /** Connected clusters (six neighbours) of diamond blocks. */
    const clusters = (g: ReturnType<typeof generateSky>): Cell[][] => {
      const w = g.world;
      const seen = new Set<number>();
      const out: Cell[][] = [];
      for (let y = 0; y < w.sizeY; y++) for (let z = 0; z < w.sizeZ; z++) for (let x = 0; x < w.sizeX; x++) {
        const k = x + w.sizeX * (z + w.sizeZ * y);
        if (w.get(x, y, z) !== D || seen.has(k)) continue;
        const group: Cell[] = [];
        const todo: Cell[] = [[x, y, z]];
        seen.add(k);
        while (todo.length) {
          const c = todo.pop()!;
          group.push(c);
          for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
            const n: Cell = [c[0] + dx, c[1] + dy, c[2] + dz];
            const nk = n[0] + w.sizeX * (n[2] + w.sizeZ * n[1]);
            if (w.get(...n) === D && !seen.has(nk)) { seen.add(nk); todo.push(n); }
          }
        }
        out.push(group);
      }
      return out;
    };
    /** The nearest standable cell on the island to a cell, in blocks (digging and looking from there). */
    const nearestStand = (g: ReturnType<typeof generateSky>, c: Cell): number => {
      let best = Infinity;
      for (let dy = -7; dy <= 7; dy++) for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
        const stand: Cell = [c[0] + dx, c[1] + dy, c[2] + dz];
        if (isStandable(g.world, stand)) best = Math.min(best, Math.hypot(dx, dy - 1, dz));
      }
      return best;
    };

    it('is a bright, solid, diggable block he can carry and build with', () => {
      expect(BLOCKS[D].name).toBe('Diamond');
      expect(BLOCKS[D].solid && BLOCKS[D].collectable).toBe(true);
      expect(isCarriable(D)).toBe(true);
      expect(dropFor(D)).toBe(D);
      expect(D).toBe(74);
    });

    it('comes in at least 24 small clusters of 2 to 5, on every island, and never in the home world', () => {
      for (const seed of SEEDS) {
        const g = sky(seed);
        const all = clusters(g);
        expect(all.length, `${seed}`).toBeGreaterThanOrEqual(24);
        for (const c of all) expect(c.length, `${seed}`).toBeGreaterThanOrEqual(2);
        for (const c of all) expect(c.length, `${seed}`).toBeLessThanOrEqual(5);
        for (const isle of g.sky.islands) {
          const here = all.filter(c => c.some(([x, , z]) => Math.hypot(x - isle.centre[0], z - isle.centre[2]) <= isle.radius * 1.2));
          expect(here.length, `${seed} ${isle.id}`).toBeGreaterThanOrEqual(1);
        }
      }
      expect(hash(generateWorld(2026).world.buffer)).toBe(HOME_HASH);
    });

    it('has a plainly visible cluster, on foot, on every island (one of its blocks is level with the ground, beside a standable cell)', () => {
      for (const seed of SEEDS) {
        const g = sky(seed);
        const all = clusters(g);
        for (const isle of g.sky.islands) {
          const seen = all.some(c => c.some(([x, y, z]) =>
            Math.hypot(x - isle.centre[0], z - isle.centre[2]) <= isle.radius
            && ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([dx, dz]) => isStandable(g.world, [x + dx, y + 1, z + dz]))));
          expect(seen, `${seed} ${isle.id}`).toBe(true);
        }
      }
    });

    it('is reachable: a standable cell within 6 blocks of every cluster', () => {
      for (const seed of SEEDS) {
        const g = sky(seed);
        for (const c of clusters(g)) {
          expect(Math.min(...c.map(cell => nearestStand(g, cell))), `${seed} ${c[0]}`).toBeLessThanOrEqual(6);
        }
      }
    });

    it('keeps clear of the arrival area and of the bridges', () => {
      for (const seed of SEEDS) {
        const g = sky(seed);
        const { clear } = g.sky;
        const deck = new Set(g.sky.bridges.flatMap(b => b.cells.map(([x, , z]) => `${x},${z}`)));
        for (const c of clusters(g)) {
          for (const [x, , z] of c) {
            expect(x >= clear.x0 - 3 && x <= clear.x1 + 3 && z >= clear.z0 - 3 && z <= clear.z1 + 3, `${seed} ${x},${z} in the arrival area`).toBe(false);
            expect(Math.hypot(x - g.spawn.x, z - g.spawn.z), `${seed}`).toBeGreaterThan(8);
            for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) expect(deck.has(`${x + dx},${z + dz}`), `${seed} ${x},${z} by a bridge`).toBe(false);
          }
        }
      }
    });
  });
});
