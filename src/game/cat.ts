import { BlockId } from '../core/blocks';
import { distance, type Rect } from '../core/village';
import { findPath, isStandable, type Cell } from '../core/pathfind';
import type { World } from '../core/world';

/** How far from Willow's house her cat may wander. */
export const CAT_RANGE = 24;
const CLOSEST = 5;
const SEARCH_NODES = 6000;

/** On the surface (open sky overhead), somewhere he can stand. */
export function catCanSit(world: World, [x, y, z]: Cell): boolean {
  if (!isStandable(world, [x, y, z])) return false;
  for (let h = y; h < world.sizeY; h++) if (world.get(x, h, z) !== BlockId.Air) return false;
  return true;
}

const inTheOpen = (world: World, [x, y, z]: Cell): boolean =>
  [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => Math.abs(world.topSolidY(x + dx, z + dz) + 1 - y) <= 1);

/**
 * A spot for the cat: outside every house, within CAT_RANGE of Willow's, on the surface and walkable
 * from her door. Null when he has built all the way round.
 */
export function catSpot(world: World, house: Rect, door: Cell, others: readonly Rect[], rng: () => number, tries = 40): Cell | null {
  for (let i = 0; i < tries; i++) {
    const x = Math.floor(house.x0 - CAT_RANGE + rng() * (house.x1 - house.x0 + 2 * CAT_RANGE + 1));
    const z = Math.floor(house.z0 - CAT_RANGE + rng() * (house.z1 - house.z0 + 2 * CAT_RANGE + 1));
    const d = distance(house, x, z);
    if (d < CLOSEST || d > CAT_RANGE || others.some(r => distance(r, x, z) < 1)) continue;
    const cell: Cell = [x, world.topSolidY(x, z) + 1, z];
    // Never down a cave ramp or a pit: about the level of her door, with no walls of ground round her.
    if (cell[1] < door[1] - 1 || cell[1] > door[1] + 4 || !catCanSit(world, cell) || !inTheOpen(world, cell)) continue;
    if (findPath(world, door, cell, SEARCH_NODES)) return cell;
  }
  return null;
}
