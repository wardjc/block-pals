import { expect, test } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { World } from '../../src/core/world';
import { castVoxelRay, type VoxelHit } from '../../src/render/voxelRay';

test('a spring is tapped where its fountain is drawn; ground seen past its corner is not blocked by it', () => {
  const w = new World(16, 8, 16);
  w.fillLayer(0, BlockId.Grass);
  w.set(5, 1, 5, BlockId.Spring);
  const cast = (x: number, z: number, past = false): string => {
    const o = { x: x - 3, y: 4, z }, d = { x: 3, y: -3, z: 0 }, len = Math.hypot(d.x, d.y);
    const h: VoxelHit = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, t: 0 };
    return castVoxelRay(w, o.x, o.y, o.z, d.x / len, d.y / len, 0, 20, true, h, false, past) ? [h.x, h.y, h.z].join() : 'none';
  };
  expect(cast(5.5, 5.5)).toBe('5,1,5');
  expect(cast(5.5, 5.5, true)).toBe('5,0,5');
  expect(cast(5.5, 5.05)).toBe('5,0,5'); // past its side
  expect(cast(6.95, 5.5)).toBe('6,0,5'); // over its top, to the ground behind
});
