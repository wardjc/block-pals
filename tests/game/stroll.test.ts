import { describe, expect, it } from 'vitest';
import { BlockId, isPlantBlock } from '../../src/core/blocks';
import { stampHouse, type HouseInfo, type HouseSpec } from '../../src/core/houses';
import { canStep, isStandable, type Cell } from '../../src/core/pathfind';
import { mulberry32 } from '../../src/core/rng';
import { distance } from '../../src/core/village';
import { World } from '../../src/core/world';
import { MAX_OUT, SEARCH_EVERY, STROLL_RANGE, VillageStroll, type StrollContext, type Stroller } from '../../src/game/stroll';

const G = 5;
const DT = 0.05;

const SPECS: HouseSpec[] = [
  { id: 'bakery', rect: { x0: 10, z0: 10, x1: 18, z1: 17 }, facing: 'south', wall: BlockId.Bricks },
  { id: 'shop', rect: { x0: 30, z0: 10, x1: 38, z1: 18 }, facing: 'south', wall: BlockId.Planks },
  { id: 'farmhouse', rect: { x0: 10, z0: 36, x1: 18, z1: 43 }, facing: 'north', wall: BlockId.Planks },
  { id: 'granny', rect: { x0: 34, z0: 34, x1: 41, z1: 41 }, facing: 'west', wall: BlockId.Planks },
];

function village(n = 1): { world: World; houses: HouseInfo[]; stroll: VillageStroll; all: Stroller[] } {
  const world = new World(56, 20, 56);
  for (let x = 0; x < 56; x++) {
    for (let z = 0; z < 56; z++) {
      world.set(x, 0, z, BlockId.Bedrock);
      for (let y = 1; y <= G; y++) world.set(x, y, z, y === G ? BlockId.Grass : BlockId.Dirt);
    }
  }
  const houses = SPECS.slice(0, n).map(s => stampHouse(world, s, G));
  const stroll = new VillageStroll(world, houses.map(h => ({ id: h.id, home: h.npcSpot, door: h.doorInside, rect: h.rect })), mulberry32(7));
  return { world, houses, stroll, all: stroll.strollers };
}

const FAR = { x: 1, y: G + 1, z: 1 };
const ctx = (over: Partial<StrollContext> = {}): StrollContext => ({ player: FAR, paused: false, quiet: false, keepHome: () => false, ...over });

function run(stroll: VillageStroll, seconds: number, c: StrollContext = ctx(), each?: () => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) { stroll.update(DT, c); each?.(); }
}
/** Runs until the condition holds; false if it never did. */
function until(stroll: VillageStroll, seconds: number, done: () => boolean, c: StrollContext = ctx()): boolean {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    if (done()) return true;
    stroll.update(DT, c);
  }
  return done();
}
const outside = (h: HouseInfo, s: Stroller): boolean => distance(h.rect, s.cell[0], s.cell[2]) > 0;
const atHome = (h: HouseInfo, s: Stroller): boolean => s.cell.join() === h.npcSpot.join() && s.state === 'home';

/** Fills every cell of the door gap. */
function fillDoor(world: World, h: HouseInfo): void {
  for (const [x, y, z] of h.doorCells) for (let dy = 0; dy < 3; dy++) world.set(x, y + dy, z, BlockId.Stone);
}

describe('village stroll', () => {
  it('starts at home, walks out of the door, then comes back', () => {
    const { stroll, houses: [h], all: [s] } = village();
    expect(atHome(h, s)).toBe(true);
    expect(s.atSpot).toBe(true);
    stroll.send(h.id);
    expect(until(stroll, 60, () => outside(h, s))).toBe(true);
    expect(s.atSpot).toBe(false);
    expect(until(stroll, 180, () => atHome(h, s))).toBe(true);
    expect(s.atSpot).toBe(true);
  });

  it('goes out by itself after a long rest', () => {
    const { stroll, all: [s] } = village();
    run(stroll, 5);
    expect(s.state).toBe('home');
    expect(until(stroll, 120, () => s.state === 'out')).toBe(true);
  });

  it('reports how far it really walked', () => {
    const { stroll, houses: [h], all: [s] } = village();
    stroll.update(DT, ctx());
    expect(s.moved).toBe(0);
    stroll.send(h.id);
    expect(until(stroll, 10, () => s.moved > 0)).toBe(true);
    expect(s.moved).toBeLessThanOrEqual(2 * DT);
  });

  it('stays put in a walled-in house', () => {
    const { world, stroll, houses: [h], all: [s] } = village();
    fillDoor(world, h);
    stroll.send(h.id);
    run(stroll, 300, ctx(), () => expect(distance(h.rect, s.cell[0], s.cell[2])).toBe(0));
    expect(s.cell.join()).toBe(h.npcSpot.join());
  });

  it('waits outside when the doorway is filled while out, and gets home once it opens', () => {
    const { world, stroll, houses: [h], all: [s] } = village();
    stroll.send(h.id);
    expect(until(stroll, 60, () => outside(h, s))).toBe(true);
    fillDoor(world, h);
    run(stroll, 200, ctx(), () => {
      expect(outside(h, s)).toBe(true);
      expect(isStandable(world, s.cell)).toBe(true);
    });
    for (const [x, y, z] of h.doorCells) for (let dy = 0; dy < 3; dy++) world.set(x, y + dy, z, BlockId.Air);
    expect(until(stroll, 120, () => atHome(h, s))).toBe(true);
  });

  it('moves to a free cell near home when the cell is filled, at home or out', () => {
    for (const goOut of [false, true]) {
      const { world, stroll, houses: [h], all: [s] } = village();
      if (goOut) {
        stroll.send(h.id);
        expect(until(stroll, 60, () => outside(h, s))).toBe(true);
      }
      const [x, y, z] = s.cell;
      world.set(x, y, z, BlockId.Stone);
      stroll.update(DT, ctx());
      expect(s.cell.join()).not.toBe([x, y, z].join());
      expect(isStandable(world, s.cell)).toBe(true);
      expect(Math.hypot(s.cell[0] - h.npcSpot[0], s.cell[2] - h.npcSpot[2])).toBeLessThanOrEqual(2);
    }
  });

  it('a filled head cell moves them too, and they return to the spot when it is free again', () => {
    const { world, stroll, houses: [h], all: [s] } = village();
    const [x, y, z] = h.npcSpot;
    world.set(x, y + 1, z, BlockId.Stone);
    stroll.update(DT, ctx());
    expect(s.cell.join()).not.toBe(h.npcSpot.join());
    expect(s.atSpot).toBe(false);
    world.set(x, y + 1, z, BlockId.Air);
    expect(until(stroll, 180, () => atHome(h, s))).toBe(true);
  });

  it('never walks into water, onto crops or down a drop of more than one', () => {
    const { world, stroll, houses: [h], all: [s] } = village();
    const [dx, , dz] = h.doorFront;
    // A moat two deep all round the front, water on one side and a crop field on the other.
    for (let x = 0; x < 56; x++) {
      for (let z = dz + 3; z < dz + 5; z++) { world.set(x, G, z, BlockId.Air); world.set(x, G - 1, z, BlockId.Air); }
      if (Math.abs(x - dx) > 2) world.set(x, G + 1, dz + 1, x < dx ? BlockId.Water : BlockId.Wheat0);
    }
    expect(isPlantBlock(BlockId.Wheat0)).toBe(true);
    for (let trip = 0; trip < 6; trip++) {
      stroll.send(h.id);
      run(stroll, 90, ctx(), () => {
        const [x, y, z] = s.cell;
        expect(y).toBe(G + 1);
        expect(z).toBeLessThan(dz + 3);
        expect(isStandable(world, s.cell)).toBe(true);
        expect(isPlantBlock(world.get(x, y, z))).toBe(false);
      });
    }
  });

  it('does not go out while a greeting or gift is waiting, and comes home if one falls due', () => {
    const { stroll, houses: [h], all: [s] } = village();
    let waiting = true;
    const c = ctx({ keepHome: id => waiting && id === h.id });
    run(stroll, 300, c, () => expect(s.state).toBe('home'));
    waiting = false;
    expect(until(stroll, 120, () => outside(h, s), c)).toBe(true);
    waiting = true;
    expect(until(stroll, 40, () => atHome(h, s), c)).toBe(true);
  });

  it('nobody goes out while it is quiet; anyone out comes home', () => {
    const { stroll, houses: [h], all: [s] } = village();
    run(stroll, 300, ctx({ quiet: true }), () => expect(s.state).toBe('home'));
    stroll.send(h.id);
    expect(until(stroll, 60, () => outside(h, s))).toBe(true);
    expect(until(stroll, 40, () => atHome(h, s), ctx({ quiet: true }))).toBe(true);
  });

  it('stops and faces him when he is within 6 blocks', () => {
    const { stroll, houses: [h], all: [s] } = village();
    stroll.send(h.id);
    expect(until(stroll, 60, () => outside(h, s))).toBe(true);
    const near = ctx({ player: { x: s.x + 4, y: s.y, z: s.z } });
    const at = [s.x, s.z];
    run(stroll, 60, near, () => expect(s.moved).toBe(0));
    expect([s.x, s.z]).toEqual(at);
    expect(s.heading).toBeCloseTo(Math.PI / 2);
  });

  it('turns back to the door at home once he has gone', () => {
    const { stroll, houses: [h], all: [s] } = village();
    const facing = s.heading;
    stroll.update(DT, ctx({ player: { x: s.x + 3, y: s.y, z: s.z } }));
    expect(s.heading).toBeCloseTo(Math.PI / 2);
    stroll.update(DT, ctx());
    expect(s.heading).toBeCloseTo(facing);
    expect(facing).toBeCloseTo(Math.atan2(h.doorInside[0] - h.npcSpot[0], h.doorInside[2] - h.npcSpot[2]));
  });

  it('does nothing at all while paused', () => {
    const { world, stroll, houses: [h], all: [s] } = village();
    stroll.send(h.id);
    run(stroll, 60, ctx({ paused: true }), () => expect(s.moved).toBe(0));
    expect(stroll.searches).toBe(0);
    world.set(...h.npcSpot, BlockId.Stone);
    stroll.update(DT, ctx({ paused: true }));
    expect(s.cell.join()).toBe(h.npcSpot.join());
  });

  it('long seeded runs: two out at most, never in a solid cell or out of range, bounded searches', () => {
    const { world, stroll, houses, all } = village(4);
    const rng = mulberry32(99);
    const previous = all.map(s => [...s.cell] as Cell);
    let frame = 0, last = -SEARCH_EVERY, seen = 0, mostOut = 0;
    const edits: Cell[] = [];
    run(stroll, 3600, ctx(), () => {
      frame++;
      if (stroll.searches !== seen) {
        expect(stroll.searches).toBe(seen + 1);
        expect(frame - last).toBeGreaterThanOrEqual(SEARCH_EVERY);
        seen = stroll.searches; last = frame;
      }
      const out = all.filter(s => s.state !== 'home').length;
      mostOut = Math.max(mostOut, out);
      expect(out).toBeLessThanOrEqual(MAX_OUT);
      all.forEach((s, i) => {
        const h = houses[i];
        expect(isStandable(world, s.cell)).toBe(true);
        expect(distance(h.rect, s.cell[0], s.cell[2])).toBeLessThanOrEqual(STROLL_RANGE);
        const p = previous[i];
        // Every cell change is a legal step (unless he built into the old cell and they hopped).
        if (p.join() !== s.cell.join() && isStandable(world, p)) expect(canStep(world, p, s.cell)).toBe(true);
        previous[i] = [...s.cell];
      });
      // He builds and unbuilds now and then, sometimes right where someone stands.
      if (frame % 400 === 0) {
        const s = all[Math.floor(rng() * all.length)];
        const c: Cell = rng() < 0.5 ? [...s.cell] : [s.cell[0] + 1, s.cell[1], s.cell[2]];
        world.set(...c, BlockId.Stone);
        edits.push(c);
        if (edits.length > 40) world.set(...edits.shift()!, BlockId.Air);
        stroll.update(0, ctx()); // they move out of the way at once
        frame++;
        if (stroll.searches !== seen) { expect(frame - last).toBeGreaterThanOrEqual(SEARCH_EVERY); seen = stroll.searches; last = frame; }
        all.forEach((o, i) => { previous[i] = [...o.cell]; });
      }
    });
    expect(mostOut).toBe(MAX_OUT);
    expect(seen).toBeGreaterThan(20);
  }, 60_000);
});

describe('a best friend comes to say hello', () => {
  const near = { x: 45.5, y: G + 1, z: 14.5 };
  const square = { x0: 0, z0: 0, x1: 55, z1: 55 };
  const beyond = (h: HouseInfo, s: Stroller): number => distance(h.rect, s.cell[0], s.cell[2]);

  it('only a best friend walks further than an ordinary stroll, and goes home again', () => {
    for (const best of [false, true]) {
      const { stroll, houses: [h], all: [s] } = village();
      const c = ctx({ player: near, village: square, bestFriend: () => best });
      let furthest = 0;
      let came = false;
      run(stroll, 900, c, () => {
        furthest = Math.max(furthest, beyond(h, s));
        came ||= Math.hypot(s.x - near.x, s.z - near.z) <= 6;
      });
      expect(furthest > STROLL_RANGE).toBe(best);
      expect(came).toBe(best);
      expect(until(stroll, 300, () => atHome(h, s))).toBe(true);
      expect(s.visiting).toBe(false);
    }
  });
});
