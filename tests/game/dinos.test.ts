import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { isStandable, type Cell } from '../../src/core/pathfind';
import { mulberry32 } from '../../src/core/rng';
import { generateSky } from '../../src/core/sky';
import { DinoHerd, MAX_DINOS, PET_COOLDOWN_SECONDS, PET_REACH, WAIT_RADIUS } from '../../src/game/dinos';

const SEEDS = [1, 2, 2026, 237, 560];
const gens = new Map<number, ReturnType<typeof generateSky>>();
const sky = (seed: number): ReturnType<typeof generateSky> => {
  let g = gens.get(seed);
  if (!g) { g = generateSky(seed); gens.set(seed, g); }
  return g;
};
/** A fresh sky each test that edits it. */
const fresh = (seed: number) => generateSky(seed);
const cellOf = (d: { x: number; y: number; z: number }): Cell => [Math.floor(d.x), d.y, Math.floor(d.z)];

function check(g: ReturnType<typeof generateSky>, herd: DinoHerd, label: string): void {
  const k = g.sky.clear;
  const seen = new Set<string>();
  for (const d of herd.dinos) {
    const c = cellOf(d);
    if (!isStandable(g.world, c)) throw new Error(`${label}: dino ${d.id} at ${c} is not standable`);
    const support = g.world.get(c[0], c[1] - 1, c[2]);
    if (support === BlockId.Cloud || support === BlockId.CloudFloor) throw new Error(`${label}: dino ${d.id} on cloud at ${c}`);
    const isl = g.sky.islands[d.island];
    if (Math.hypot(d.x - isl.centre[0], d.z - isl.centre[2]) > isl.radius * 1.15 + 1) throw new Error(`${label}: dino ${d.id} left its island`);
    if (c[0] >= k.x0 && c[0] <= k.x1 && c[2] >= k.z0 && c[2] <= k.z1) throw new Error(`${label}: dino ${d.id} in the arrival area`);
    if (seen.has(c.join())) throw new Error(`${label}: two dinos share ${c}`);
    seen.add(c.join());
  }
}

describe('the dinosaur herd', () => {
  it('spawns up to eight, a mix of kinds and variants, one on each island first, the same every time', () => {
    for (const seed of SEEDS) {
      const g = sky(seed);
      const a = new DinoHerd(g.sky, mulberry32(seed));
      const b = new DinoHerd(g.sky, mulberry32(seed));
      expect(a.dinos.length).toBeLessThanOrEqual(MAX_DINOS);
      expect(a.dinos.length).toBeGreaterThanOrEqual(6);
      expect(new Set(a.dinos.map(d => d.kind)).size).toBe(3);
      expect(new Set(a.dinos.map(d => d.variant)).size).toBeGreaterThanOrEqual(2);
      expect(a.dinos).toEqual(b.dinos);
      check(g, a, `${seed} start`);
      expect(a.occupiedCells()).toHaveLength(a.dinos.length);
    }
  });

  it('wanders for ten simulated minutes: stays standable, on its island, off cloud, clear of the arrival area, never overlapping', () => {
    for (const seed of SEEDS) {
      const g = sky(seed);
      const herd = new DinoHerd(g.sky, mulberry32(seed + 1));
      const start = herd.dinos.map(d => ({ x: d.x, z: d.z }));
      const states = new Set<string>();
      for (let t = 0; t < 6000; t++) {
        herd.update({ world: g.world, player: null, dt: 0.1 });
        for (const d of herd.dinos) states.add(d.state);
        if (t % 5 === 0) check(g, herd, `${seed} t=${t}`);
      }
      expect(states.has('walk') && states.has('idle')).toBe(true);
      expect(herd.dinos.some((d, i) => Math.hypot(d.x - start[i].x, d.z - start[i].z) > 1)).toBe(true);
    }
  });

  it('never follows him: a still player on the island is never approached by a wandering dino', () => {
    for (const seed of SEEDS) {
      const g = sky(seed);
      const herd = new DinoHerd(g.sky, mulberry32(seed));
      const isle = g.sky.islands[1];
      const player = { x: isle.centre[0] + 0.5, y: isle.centre[1], z: isle.centre[2] + 0.5 };
      const last = new Map<number, number>();
      for (let t = 0; t < 3000; t++) {
        herd.update({ world: g.world, player, dt: 0.1 });
        for (const d of herd.dinos) {
          const dist = Math.hypot(d.x - player.x, d.z - player.z);
          // Inside the waiting circle it stays put or, after its patience, goes only away.
          if (dist < WAIT_RADIUS && (last.get(d.id) ?? Infinity) < WAIT_RADIUS) expect(dist, `${seed} dino ${d.id}`).toBeGreaterThanOrEqual(last.get(d.id)! - 1e-6);
          last.set(d.id, dist);
        }
      }
    }
  });

  it('waits for him: he walks up from 6 blocks and the dino is within petting reach, facing him, and calm', () => {
    for (const seed of SEEDS) {
      const g = sky(seed);
      const herd = new DinoHerd(g.sky, mulberry32(seed));
      for (let t = 0; t < 200; t++) herd.update({ world: g.world, player: null, dt: 0.1 });
      for (const d of herd.dinos) {
        const c = cellOf(d);
        // Come in from 6 blocks along any free line of standable cells at his level.
        let start: { x: number; z: number } | null = null;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const far: Cell = [c[0] + dx * 6, c[1], c[2] + dz * 6];
          if (isStandable(g.world, far)) { start = { x: far[0] + 0.5, z: far[2] + 0.5 }; break; }
        }
        if (!start) continue;
        const px = { x: start.x, y: d.y, z: start.z };
        const from = { x: d.x, z: d.z };
        const speed = 3;
        const dir = Math.hypot(d.x - px.x, d.z - px.z);
        for (let t = 0; t < 200 && Math.hypot(d.x - px.x, d.z - px.z) > 1.4; t++) {
          const dist = Math.hypot(d.x - px.x, d.z - px.z);
          px.x += (d.x - px.x) / dist * speed * 0.1;
          px.z += (d.z - px.z) / dist * speed * 0.1;
          herd.update({ world: g.world, player: px, dt: 0.1 });
        }
        expect(dir).toBeGreaterThan(5);
        // Settle a moment, as a child pausing to look.
        for (let t = 0; t < 15; t++) herd.update({ world: g.world, player: px, dt: 0.1 });
        const near = Math.hypot(d.x - px.x, d.z - px.z);
        expect(near, `${seed} dino ${d.id}`).toBeLessThanOrEqual(PET_REACH);
        expect(d.state).toBe('idle');
        const want = Math.atan2(px.x - d.x, px.z - d.z);
        const off = Math.abs(((d.heading - want + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        expect(off, `${seed} dino ${d.id} faces him`).toBeLessThan(0.2);
        expect(Math.hypot(d.x - from.x, d.z - from.z)).toBeLessThan(6);
        expect(herd.pet(d.id)).toBe(true);
      }
    }
  });

  it('after 12 seconds beside him without a pat it may wander again, only ever away from him', () => {
    const g = sky(2026);
    const herd = new DinoHerd(g.sky, mulberry32(2));
    const d = herd.dinos[0];
    for (let t = 0; t < 100; t++) herd.update({ world: g.world, player: null, dt: 0.1 });
    const player = { x: d.x + 2, y: d.y, z: d.z };
    const at = { x: d.x, z: d.z };
    for (let t = 0; t < 110; t++) herd.update({ world: g.world, player, dt: 0.1 });
    expect(Math.hypot(d.x - at.x, d.z - at.z)).toBeLessThan(0.01);
    let last = Math.hypot(d.x - player.x, d.z - player.z);
    for (let t = 0; t < 300; t++) {
      herd.update({ world: g.world, player, dt: 0.1 });
      const now = Math.hypot(d.x - player.x, d.z - player.z);
      if (last < WAIT_RADIUS) expect(now).toBeGreaterThanOrEqual(last - 1e-6);
      last = now;
    }
  });

  it('pushing into one never blocks him for more than 2 seconds: it steps aside, just far enough, and stays on its island', () => {
    for (const seed of SEEDS) {
      const g = sky(seed);
      const herd = new DinoHerd(g.sky, mulberry32(seed));
      for (let t = 0; t < 100; t++) herd.update({ world: g.world, player: null, dt: 0.1 });
      for (const d of herd.dinos) {
        const player = { x: d.x, y: d.y, z: d.z };
        let clearAt = -1;
        for (let t = 0; t < 40; t++) {
          herd.update({ world: g.world, player, dt: 0.1 });
          if (Math.hypot(d.x - player.x, d.z - player.z) >= 0.7) { clearAt = t; break; }
        }
        expect(clearAt, `${seed} dino ${d.id}`).toBeGreaterThanOrEqual(0);
        expect(clearAt).toBeLessThan(20);
        expect(Math.hypot(d.x - player.x, d.z - player.z)).toBeLessThan(2.5);
        check(g, herd, `${seed} after the push`);
      }
    }
  });

  it('settles to a free standable cell on its island when the ground under it is dug or a block is built on it', () => {
    for (const seed of SEEDS) {
      const g = fresh(seed);
      const herd = new DinoHerd(g.sky, mulberry32(seed));
      for (let t = 0; t < 50; t++) herd.update({ world: g.world, player: null, dt: 0.1 });
      const dug = herd.dinos[0], built = herd.dinos[1];
      const dc = cellOf(dug), bc = cellOf(built);
      g.world.set(dc[0], dc[1] - 1, dc[2], BlockId.Air);
      g.world.set(bc[0], bc[1], bc[2], BlockId.Planks);
      for (const [x, y, z] of [[bc[0] + 1, bc[1], bc[2]], [bc[0], bc[1], bc[2] + 1], [bc[0] - 1, bc[1], bc[2]]] as Cell[]) g.world.set(x, y, z, BlockId.Planks);
      herd.update({ world: g.world, player: null, dt: 0.1 });
      for (let t = 0; t < 20; t++) herd.update({ world: g.world, player: null, dt: 0.1 });
      check(g, herd, `${seed} after edits`);
      expect(cellOf(dug).join()).not.toBe(dc.join());
      expect(cellOf(built).join()).not.toBe(bc.join());
      expect(herd.dinos).toHaveLength(new DinoHerd(g.sky, mulberry32(seed)).dinos.length);
      // And on with wandering, with edits made in between, for another minute.
      for (let t = 0; t < 600; t++) {
        herd.update({ world: g.world, player: null, dt: 0.1 });
        if (t % 5 === 0 && t % 100 !== 0) check(g, herd, `${seed} t=${t}`);
        if (t % 100 === 0) { const c = cellOf(herd.dinos[t / 100 % herd.dinos.length]); g.world.set(c[0], c[1], c[2], BlockId.Stone); }
      }
    }
  });

  it('is petted once per pat: one event, a short happy state, then a cooldown', () => {
    const g = sky(2026);
    const herd = new DinoHerd(g.sky, mulberry32(3));
    expect(herd.pet(0)).toBe(true);
    expect(herd.dinos[0].state).toBe('happy');
    expect(herd.pet(0)).toBe(false);
    const events = herd.update({ world: g.world, player: null, dt: 0.1 });
    expect(events).toEqual([{ type: 'pet', id: 0, kind: herd.dinos[0].kind }]);
    expect(herd.update({ world: g.world, player: null, dt: 0.1 })).toEqual([]);
    expect(herd.dinos[0].state).toBe('happy');
    for (let t = 0; t < 14; t++) herd.update({ world: g.world, player: null, dt: 0.1 });
    expect(herd.dinos[0].state).not.toBe('happy');
    for (let t = 0; t < PET_COOLDOWN_SECONDS * 10; t++) herd.update({ world: g.world, player: null, dt: 0.1 });
    expect(herd.pet(0)).toBe(true);
    expect(herd.pet(99)).toBe(false);
  });

  it('is cheap per frame: 8 dinosaurs, 3000 updates, no wall-clock limit tighter than a generous bound', () => {
    const g = sky(2026);
    const herd = new DinoHerd(g.sky, mulberry32(5));
    const t0 = performance.now();
    for (let t = 0; t < 3000; t++) herd.update({ world: g.world, player: null, dt: 1 / 60 });
    const perFrame = (performance.now() - t0) / 3000;
    expect(perFrame).toBeLessThan(5);
  });
});

it('keeps wandering dinosaurs off a town bridge resurfaced with solid blocks', () => {
  // The bridge may join an island with no dinosaur, so use the first world where it joins one that has some.
  const found = Array.from({ length: 30 }, (_, i) => i + 1).map(seed => {
    const { world, sky } = fresh(seed);
    const herd = new DinoHerd(sky, mulberry32(seed));
    const island = sky.islands.findIndex(i => i.id === sky.town.bridge.to);
    return { world, bridge: sky.town.bridge, herd, dino: herd.dinos.find(d => d.island === island) };
  }).find(w => w.dino)!;
  const { world, bridge, herd } = found;
  const dino = found.dino!;
  const [x, y, z] = bridge.cells.reduce((a, b) =>
    Math.hypot(a[0] - dino.x, a[2] - dino.z) < Math.hypot(b[0] - dino.x, b[2] - dino.z) ? a : b);
  world.set(x, y - 1, z, BlockId.Planks);
  Object.assign(dino, { x: x + 0.5, y, z: z + 0.5 });
  herd.update({ world, player: null, dt: 0.1 });
  expect(bridge.cells).not.toContainEqual(cellOf(dino));
});
