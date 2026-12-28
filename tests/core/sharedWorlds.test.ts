import { expect, test, vi } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { generateWorld } from '../../src/core/worldgen';

test.each([1234, 2026])('the shared world %i is exactly what the generator builds', async seed => {
  const real = await vi.importActual<typeof import('../../src/core/worldgen')>('../../src/core/worldgen');
  generateWorld(seed);
  const { world, ...layout } = generateWorld(seed);
  const { world: built, ...plan } = real.generateWorld(seed);
  expect(Buffer.compare(world.buffer, built.buffer)).toBe(0);
  expect([world.sizeX, world.sizeY, world.sizeZ]).toEqual([built.sizeX, built.sizeY, built.sizeZ]);
  // How long the caves took to build is the one thing that differs from run to run.
  const { timings: _a, ...caves } = layout.caves;
  const { timings: _b, ...planned } = plan.caves;
  expect({ ...layout, caves }).toStrictEqual({ ...plan, caves: planned });
});

test('each call gets its own copy: a change to one is never seen by another', () => {
  const a = generateWorld(2026);
  const [x, y, z] = [Math.floor(a.spawn.x), Math.floor(a.spawn.y) - 1, Math.floor(a.spawn.z)];
  const before = a.world.get(x, y, z);
  a.world.set(x, y, z, BlockId.Glass);
  a.spawn.x += 50;
  a.towerRoute.length = 0;
  const b = generateWorld(2026);
  expect(b.world.get(x, y, z)).toBe(before);
  expect(b.world.edits()).toEqual([]);
  expect(b.spawn.x).toBe(a.spawn.x - 50);
  expect(b.towerRoute.length).toBeGreaterThan(0);
});
