import { describe, expect, test } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { World } from '../../src/core/world';
import { TREE_HEIGHT, TREE_REACH, isChristmasTime, treeBoxes, treeFits, treeSpot, treeView } from '../../src/render/christmas';

const SQUARE = { x0: 4, z0: 4, x1: 16, z1: 12 };
function flat(): World {
  const w = new World(24, 16, 24);
  for (let x = 0; x < 24; x++) for (let z = 0; z < 24; z++) w.set(x, 0, z, BlockId.Grass);
  return w;
}

describe('the village Christmas tree', () => {
  test('is up from 1 December to 6 January only', () => {
    const on = (y: number, m: number, d: number): boolean => isChristmasTime(new Date(y, m - 1, d, 12));
    expect([on(2026, 11, 30), on(2026, 12, 1), on(2026, 12, 25), on(2027, 1, 6), on(2027, 1, 7), on(2027, 7, 1)])
      .toEqual([false, true, true, true, false, false]);
  });

  test('stands in the middle of an empty square', () => {
    expect(treeSpot(flat(), SQUARE, 1)).toEqual([10, 1, 8]);
  });

  test('never stands in anything he built, changes no block, and gives up when there is no room', () => {
    const w = flat();
    w.set(10, 5, 8, BlockId.Planks); // even high up inside the branches
    w.markClean();
    const spot = treeSpot(w, SQUARE, 1)!;
    expect(treeFits(w, spot)).toBe(true);
    expect(Math.max(Math.abs(spot[0] - 10), Math.abs(spot[2] - 8))).toBeGreaterThan(TREE_REACH);
    expect(w.isDirty()).toBe(false);
    for (let x = 4; x <= 16; x += 3) for (let z = 4; z <= 12; z += 3) w.set(x, 1, z, BlockId.Planks);
    expect(treeSpot(w, SQUARE, 1)).toBeNull();
  });

  test('never fills the screen: gone with the camera inside, see-through when he is behind it', () => {
    const foot = { x: 0, y: 1, z: 0 };
    expect(treeView({ x: 0, y: 3, z: 1 }, { x: 0, y: 1, z: 6 }, foot)).toBe('hidden');
    expect(treeView({ x: 0, y: 4, z: -6 }, { x: 0, y: 1, z: 5 }, foot)).toBe('clear');
    expect(treeView({ x: 0, y: 4, z: 10 }, { x: 0, y: 1, z: 5 }, foot)).toBe('solid');
  });

  test('keeps inside the cells it checked', () => {
    for (const b of treeBoxes()) {
      expect(Math.abs(b.x) + b.w / 2).toBeLessThanOrEqual(TREE_REACH + 0.5);
      expect(Math.abs(b.z) + b.d / 2).toBeLessThanOrEqual(TREE_REACH + 0.5);
      expect(b.y - b.h / 2).toBeGreaterThanOrEqual(-0.03);
      expect(b.y + b.h / 2).toBeLessThanOrEqual(TREE_HEIGHT);
    }
  });
});
