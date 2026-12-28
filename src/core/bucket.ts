import { BlockId, isPlantBlock } from './blocks';
import type { Streams } from './flow';
import type { Inventory } from './inventory';
import { ItemId } from './items';
import type { Cell } from './pathfind';
import { canPlace, withinReach } from './placement';
import type { World } from './world';

/**
 * The bucket is one thing with two faces: exactly one of Bucket and FullBucket is ever in the bag,
 * and these two swaps are the only things that change which.
 */
const holds = (bag: Inventory, from: ItemId, to: ItemId): boolean => bag.count(from) === 1 && bag.count(to) === 0;

function swap(bag: Inventory, from: ItemId, to: ItemId): void {
  bag.remove(from, 1);
  bag.add(to, 1);
}

/**
 * Fills the empty bucket from the water in this cell: a spring is scooped up (it goes), pond water
 * and streams are never lowered. Null when nothing changed.
 */
export function fillBucket(world: World, streams: Streams, bag: Inventory, feet: Cell, cell: Cell): 'water' | 'spring' | null {
  if (!holds(bag, ItemId.Bucket, ItemId.FullBucket) || !withinReach(feet, cell) || !world.inBounds(...cell)) return null;
  const id = world.get(...cell);
  if (id !== BlockId.Spring && id !== BlockId.Water && !streams.at(...cell)) return null;
  swap(bag, ItemId.Bucket, ItemId.FullBucket);
  if (id !== BlockId.Spring) return 'water';
  world.set(...cell, BlockId.Air);
  return 'spring';
}

/** The ordinary placement rules, and only into air: a pond is never poured over, nor a plant's room to grow up. */
export function canPour(world: World, cell: Cell, occupied: Cell[]): boolean {
  return world.get(...cell) === BlockId.Air && !isPlantBlock(world.get(cell[0], cell[1] - 1, cell[2])) && canPlace(world, cell, occupied);
}

export function pourBucket(world: World, bag: Inventory, feet: Cell, occupied: Cell[], cell: Cell): boolean {
  if (!holds(bag, ItemId.FullBucket, ItemId.Bucket) || !withinReach(feet, cell) || !canPour(world, cell, occupied)) return false;
  swap(bag, ItemId.FullBucket, ItemId.Bucket);
  world.set(...cell, BlockId.Spring);
  return true;
}
