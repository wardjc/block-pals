import { describe, expect, test } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { JOIN_AFTER, flowFrom, MAX_SPRINGS, SPRING_CAP, Streams, waterAlong } from '../../src/core/flow';
import { World } from '../../src/core/world';
import type { Cell } from '../../src/core/pathfind';

/** A flat floor of stone at y 0 (and air above). */
function flat(size = 24, height = 16): World {
  const w = new World(size, height, size);
  w.fillLayer(0, BlockId.Stone);
  return w;
}
const keys = (w: World, spring: Cell): string[] => flowFrom(w, spring).map(c => `${c.x},${c.y},${c.z}`).sort();
const spring = (w: World, c: Cell): void => w.set(...c, BlockId.Spring);
const wetKeys = (s: Streams): string[] => [...s.cells()].map(c => `${c.x},${c.y},${c.z}`).sort();

describe('flow', () => {
  test('spreads up to 4 cells on the level and no further', () => {
    const w = flat();
    spring(w, [10, 1, 10]);
    const cells = flowFrom(w, [10, 1, 10]);
    expect(cells).toHaveLength(41); // the diamond of radius 4
    for (const c of cells) expect(Math.abs(c.x - 10) + Math.abs(c.z - 10)).toBeLessThanOrEqual(4);
    expect(cells.every(c => c.y === 1 && !c.falling)).toBe(true);
  });

  test('falls straight down to the first floor, then spreads again', () => {
    const w = flat();
    spring(w, [10, 6, 10]);
    const cells = flowFrom(w, [10, 6, 10]);
    const column = cells.filter(c => c.x === 10 && c.z === 10);
    expect(column.map(c => c.y).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(column.find(c => c.y === 1)!.falling).toBe(false);
    expect(column.find(c => c.y === 6)!.falling).toBe(true);
    expect(cells).toHaveLength(5 + 41);
  });

  test('goes down again at an edge', () => {
    const w = flat();
    for (let x = 0; x <= 11; x++) for (let z = 0; z < 24; z++) w.set(x, 3, z, BlockId.Stone);
    spring(w, [10, 4, 10]);
    const got = keys(w, [10, 4, 10]);
    expect(got).toContain('12,4,10'); // over the edge
    expect(got).toContain('12,1,10'); // on the floor below
    expect(got).not.toContain('13,4,10'); // water does not fly on past the edge
  });

  test('a blocked stream finds its way round, and comes back when the block goes', () => {
    const w = flat();
    spring(w, [10, 1, 10]);
    const s = new Streams(w);
    const before = wetKeys(s);
    w.set(11, 1, 10, BlockId.Stone);
    s.flush();
    expect(wetKeys(s)).not.toContain('11,1,10');
    expect(wetKeys(s)).toContain('12,1,10');
    w.set(11, 1, 10, BlockId.Air);
    s.flush();
    expect(wetKeys(s)).toEqual(before);
  });

  test('never enters a cell that is not air, and never changes the world', () => {
    const w = flat();
    const things = [BlockId.Wheat0, BlockId.Chest, BlockId.Lamp, BlockId.DoorFrame, BlockId.Water, BlockId.Glass, BlockId.Fence];
    things.forEach((id, i) => w.set(8 + i, 1, 11, id));
    spring(w, [10, 1, 10]);
    const before = w.buffer.slice();
    const edits = w.edits().length;
    for (const c of flowFrom(w, [10, 1, 10])) expect([BlockId.Air, BlockId.Spring]).toContain(w.get(c.x, c.y, c.z));
    new Streams(w).flush();
    expect(w.buffer).toEqual(before);
    expect(w.edits()).toHaveLength(edits);
  });

  test('falling into pond water or onto a plant stops there', () => {
    const w = flat();
    w.set(10, 1, 10, BlockId.Water);
    w.set(5, 1, 5, BlockId.Carrot0);
    spring(w, [10, 4, 10]);
    spring(w, [5, 4, 5]);
    expect(keys(w, [10, 4, 10])).toEqual(['10,2,10', '10,3,10', '10,4,10']);
    expect(keys(w, [5, 4, 5])).toEqual(['5,2,5', '5,3,5', '5,4,5']);
  });

  test('water falling to the cloud floor stops; a spring poured on it still spreads', () => {
    const w = new World(24, 16, 24);
    w.fillLayer(0, BlockId.CloudFloor);
    w.set(10, 5, 10, BlockId.Spring);
    expect(flowFrom(w, [10, 5, 10])).toHaveLength(5);
    w.set(4, 1, 4, BlockId.Spring);
    expect(flowFrom(w, [4, 1, 4]).length).toBeGreaterThan(20);
  });

  test('stops at the edge of the world', () => {
    const w = flat();
    spring(w, [0, 1, 0]);
    const cells = flowFrom(w, [0, 1, 0]);
    expect(cells).toHaveLength(15);
    expect(cells.every(c => w.inBounds(c.x, c.y, c.z))).toBe(true);
  });

  test('one spring wets at most 160 cells', () => {
    // A tall staircase of ledges would run for ever without the cap.
    const w = new World(64, 40, 64);
    w.fillLayer(0, BlockId.Stone);
    for (let step = 0; step < 6; step++) w.set(32, 30 - step * 4, 32 + step, BlockId.Stone);
    spring(w, [32, 39, 32]);
    expect(flowFrom(w, [32, 39, 32]).length).toBe(SPRING_CAP);
  });

  test('past 24 springs the rest are still puddles', () => {
    const w = flat(200, 4);
    for (let i = 0; i < MAX_SPRINGS + 2; i++) spring(w, [6 + (i % 13) * 14, 1, 6 + Math.floor(i / 13) * 14]);
    const s = new Streams(w);
    expect([...s.cells()].length).toBe(MAX_SPRINGS * 41 + 2);
  });

  test('the same springs give the same water whatever order they were placed in', () => {
    const places: Cell[] = [[5, 1, 5], [8, 1, 8], [12, 5, 6], [3, 1, 14]];
    const build = (order: Cell[]) => {
      const w = flat();
      const s = new Streams(w);
      for (const c of order) { spring(w, c); s.update(); }
      s.flush();
      return wetKeys(s);
    };
    expect(build([...places].reverse())).toEqual(build(places));
  });

  test('update does at most one spring of work at a time, and a far change costs nothing', () => {
    const w = flat(64);
    spring(w, [5, 1, 5]);
    spring(w, [40, 1, 40]);
    const s = new Streams(w);
    const v = s.version;
    w.set(20, 1, 20, BlockId.Stone);
    expect(s.update()).toBe(false);
    expect(s.version).toBe(v);
    w.set(6, 1, 5, BlockId.Stone);
    w.set(41, 1, 40, BlockId.Stone);
    expect(s.pending).toBe(2);
    expect(s.update()).toBe(false); // redrawn once, when both are worked out
    expect([s.pending, s.version]).toEqual([1, v]);
    expect(s.update()).toBe(true);
    expect([s.pending, s.version]).toEqual([0, v + 1]);
  });

  test('digging without a pause beside two springs still redraws the water about twice a second', () => {
    const w = flat(64);
    spring(w, [5, 1, 5]);
    spring(w, [8, 1, 5]);
    const s = new Streams(w);
    s.flush();
    const v = s.version;
    for (let i = 0; i < 2 * JOIN_AFTER; i++) {
      w.set(6, 1, 6, i % 2 ? BlockId.Air : BlockId.Stone); // touches both, every frame
      s.update();
    }
    expect(s.version - v).toBeGreaterThanOrEqual(2);
    expect(s.version - v).toBeLessThanOrEqual(3);
  });

  test('a spring taken away takes its water with it', () => {
    const w = flat();
    spring(w, [10, 1, 10]);
    const s = new Streams(w);
    w.set(10, 1, 10, BlockId.Air);
    expect(s.update()).toBe(true);
    expect([...s.cells()]).toEqual([]);
  });

  test('near a plant: two cells or fewer on the same or next level', () => {
    const w = flat();
    spring(w, [10, 1, 10]);
    const s = new Streams(w);
    expect(s.watered([16, 1, 10])).toBe(true); // 2 from the stream's end
    expect(s.watered([17, 1, 10])).toBe(false);
    expect(s.watered([10, 2, 10])).toBe(true);
    expect(s.watered([10, 4, 10])).toBe(false);
  });
});

describe('the water under a finger', () => {
  const down = { x: 0, y: -1, z: 0 };
  test('pond water, a spring and a stream are found; dry ground and water behind a block are not', () => {
    const w = flat();
    w.set(3, 1, 3, BlockId.Water);
    spring(w, [10, 1, 10]);
    const s = new Streams(w);
    const at = (x: number, z: number) => waterAlong(w, s, { x: x + 0.5, y: 6, z: z + 0.5 }, down, 20);
    expect(at(3, 3)).toEqual([3, 1, 3]);
    expect(at(10, 10)).toEqual([10, 1, 10]);
    expect(at(12, 10)).toEqual([12, 1, 10]);
    expect(at(20, 20)).toBeNull();
    w.set(3, 3, 3, BlockId.Stone);
    expect(at(3, 3)).toBeNull();
  });
  test('a shallow stream is not in the way of what is behind it', () => {
    const w = flat();
    spring(w, [10, 1, 10]);
    const s = new Streams(w);
    // A level ray above the quarter block of water, towards a wall.
    w.set(16, 1, 10, BlockId.Stone);
    s.flush();
    expect(waterAlong(w, s, { x: 12.5, y: 1.6, z: 10.5 }, { x: 1, y: 0, z: 0 }, 20)).toBeNull();
    expect(waterAlong(w, s, { x: 12.5, y: 1.1, z: 10.5 }, { x: 1, y: 0, z: 0 }, 20)).toEqual([13, 1, 10]); // not the cell it starts in
  });
  test('found from a camera that sits in a leaf or in a waterfall', () => {
    const w = flat();
    w.set(3, 1, 3, BlockId.Water);
    w.set(3, 6, 3, BlockId.Leaves);
    const s = new Streams(w);
    expect(waterAlong(w, s, { x: 3.5, y: 6.5, z: 3.5 }, down, 20)).toEqual([3, 1, 3]);
    for (let y = 1; y <= 8; y++) w.set(12, y, 12, BlockId.Stone);
    spring(w, [12, 9, 12]);
    s.flush();
    expect(s.at(13, 5, 12)?.falling).toBe(true);
    expect(waterAlong(w, s, { x: 13.5, y: 5.5, z: 12.5 }, { x: 1, y: 0, z: 0 }, 6)).toBeNull();
  });
});
