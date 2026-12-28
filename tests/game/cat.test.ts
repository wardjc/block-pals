import { describe, expect, it } from 'vitest';
import { distance } from '../../src/core/village';
import { mulberry32 } from '../../src/core/rng';
import { findPath } from '../../src/core/pathfind';
import { generateWorld } from '../../src/core/worldgen';
import { CAT_RANGE, catCanSit, catSpot } from '../../src/game/cat';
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
});
