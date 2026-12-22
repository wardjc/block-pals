import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { isStandable, type Cell } from '../../src/core/pathfind';
import { mulberry32 } from '../../src/core/rng';
import { generateSky } from '../../src/core/sky';
import { DinoHerd, MAX_DINOS, PET_COOLDOWN_SECONDS } from '../../src/game/dinos';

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

  it('never follows him: a still player is not approached, and a close one is given room', () => {
    for (const seed of SEEDS) {
      const g = sky(seed);
      const herd = new DinoHerd(g.sky, mulberry32(seed));
      const isle = g.sky.islands[1];
      const player = { x: isle.centre[0] + 0.5, y: isle.centre[1], z: isle.centre[2] + 0.5 };
      let closest = Infinity;
      for (let t = 0; t < 3000; t++) {
        herd.update({ world: g.world, player, dt: 0.1 });
        if (t > 100) for (const d of herd.dinos) closest = Math.min(closest, Math.hypot(d.x - player.x, d.z - player.z));
      }
      expect(closest, `${seed}`).toBeGreaterThan(1.2);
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
