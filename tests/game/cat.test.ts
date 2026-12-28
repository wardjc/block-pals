import { describe, expect, it } from 'vitest';
import { distance } from '../../src/core/village';
import { mulberry32 } from '../../src/core/rng';
import { findPath } from '../../src/core/pathfind';
import { generateWorld } from '../../src/core/worldgen';
import { CAT_RANGE, catCanSit, catNear, catSpot } from '../../src/game/cat';
import { BlockId } from '../../src/core/blocks';

describe("Willow's cat", () => {
  it('sits on the surface near her house, outside every house, where he can walk; a block on the spot moves her', () => {
    const { world, village } = generateWorld(2026);
    const house = village.houses.find(h => h.id === 'granny')!;
    const rects = village.houses.map(h => h.rect);
    const rng = mulberry32(3);
    for (let i = 0; i < 6; i++) {
      const spot = catSpot(world, house.rect, house.doorFront, rects, rng)!;
      expect(spot).not.toBeNull();
      expect(distance(house.rect, spot[0], spot[2])).toBeLessThanOrEqual(CAT_RANGE);
      expect(rects.every(r => distance(r, spot[0], spot[2]) >= 1)).toBe(true);
      expect(spot[1]).toBeGreaterThanOrEqual(house.doorFront[1] - 1);
      expect(findPath(world, house.doorFront, spot, 6000)).not.toBeNull();
      world.set(...spot, BlockId.Stone);
      expect(catCanSit(world, spot)).toBe(false);
      world.set(...spot, BlockId.Air);
    }
  });

  it('is still found with a block or a hole on the doorstep, and comes to him when the house is walled in', () => {
    const { world, village } = generateWorld(2026);
    const house = village.houses.find(h => h.id === 'granny')!;
    const rects = village.houses.map(h => h.rect);
    const look = (tries: number) => {
      const rng = mulberry32(5);
      for (let i = 0; i < tries; i++) { const c = catSpot(world, house.rect, house.doorFront, rects, rng); if (c) return c; }
      return null;
    };
    const [x, y, z] = house.doorFront;
    world.set(x, y, z, BlockId.Stone);
    expect(look(12)).not.toBeNull();
    world.set(x, y, z, BlockId.Air);
    world.set(x, y - 1, z, BlockId.Air);
    expect(look(12)).not.toBeNull();
    const r = house.rect;
    for (let wx = r.x0 - 4; wx <= r.x1 + 4; wx++) {
      for (let wz = r.z0 - 4; wz <= r.z1 + 4; wz++) {
        if (wx !== r.x0 - 4 && wx !== r.x1 + 4 && wz !== r.z0 - 4 && wz !== r.z1 + 4) continue;
        for (let h = 0, top = world.topSolidY(wx, wz); h < 3; h++) world.set(wx, top + 1 + h, wz, BlockId.Stone);
      }
    }
    expect(look(12)).toBeNull();
    const feet = village.houses.find(h => h.id === 'bakery')!.doorFront;
    const near = catNear(world, feet)!;
    expect(near).not.toBeNull();
    expect(catCanSit(world, near)).toBe(true);
    expect(Math.hypot(near[0] - feet[0], near[2] - feet[2])).toBeLessThan(9);
  });
});
