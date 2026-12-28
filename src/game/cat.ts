import { BlockId } from '../core/blocks';
import { distance, type Rect } from '../core/village';
import { findPath, isStandable, settleCell, type Cell } from '../core/pathfind';
import type { World } from '../core/world';

/** How far from Willow's house her cat may wander. */
export const CAT_RANGE = 24;
const CLOSEST = 5;
const SEARCH_NODES = 6000;
const NEAR_NODES = 60;

/** On the surface (open sky overhead), somewhere he can stand. */
export function catCanSit(world: World, [x, y, z]: Cell): boolean {
  if (!isStandable(world, [x, y, z])) return false;
  for (let h = y; h < world.sizeY; h++) if (world.get(x, h, z) !== BlockId.Air) return false;
  return true;
}

/** Level ground all round (two blocks each way): never in a trench, a cave mouth or on a roof edge. */
const inTheOpen = (world: World, [x, y, z]: Cell): boolean => {
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) if (Math.abs(world.topSolidY(x + dx, z + dz) + 1 - y) > 1) return false;
  }
  return true;
};

/**
 * A spot for the cat: outside every house, within CAT_RANGE of Willow's, on the surface and walkable
 * from her door (or beside it, if a block or a hole is in the way). At most one path is searched for per call, so a
 * null only means "not this time": the caller tries again, and after a while uses `catNear`.
 */
export function catSpot(world: World, house: Rect, door: Cell, others: readonly Rect[], rng: () => number, tries = 120): Cell | null {
  for (let i = 0; i < tries; i++) {
    const x = Math.floor(house.x0 - CAT_RANGE + rng() * (house.x1 - house.x0 + 2 * CAT_RANGE + 1));
    const z = Math.floor(house.z0 - CAT_RANGE + rng() * (house.z1 - house.z0 + 2 * CAT_RANGE + 1));
    const d = distance(house, x, z);
    if (d < CLOSEST || d > CAT_RANGE || others.some(r => distance(r, x, z) < 1)) continue;
    const cell: Cell = [x, world.topSolidY(x, z) + 1, z];
    // Never down a cave ramp or a pit: about the level of her door, with no walls of ground round her.
    if (cell[1] < door[1] - 1 || cell[1] > door[1] + 4 || !catCanSit(world, cell) || !inTheOpen(world, cell)) continue;
    return findPath(world, settleCell(world, door), cell, SEARCH_NODES) ? cell : null;
  }
  return null;
}

/** Her house is walled in: a spot in the open a few steps from him instead, so the job can always be finished. */
export function catNear(world: World, feet: Cell): Cell | null {
  for (let r = 2; r <= 6; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = feet[0] + dx, z = feet[2] + dz;
        const cell: Cell = [x, world.topSolidY(x, z) + 1, z];
        if (Math.abs(cell[1] - feet[1]) <= 2 && world.inBounds(...cell) && catCanSit(world, cell) && findPath(world, feet, cell, NEAR_NODES)) return cell;
      }
    }
  }
  return null;
}
