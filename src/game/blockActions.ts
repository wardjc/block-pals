import { BlockId, isPlantBlock, yieldOf } from '../core/blocks';
import { cropOf, yields } from '../core/crops';
import type { Inventory } from '../core/inventory';
import { isItemId, ITEMS, type StackId } from '../core/items';
import type { Cell } from '../core/pathfind';
import { canCollect, canPlace, withinPickReach, withinReach } from '../core/placement';
import type { World } from '../core/world';
import type { Farm } from './farm';

export type DigEvent = { type: 'drained'; cell: Cell } | { type: 'collected'; id: StackId } | { type: 'full'; id: StackId } | { type: 'gem' };

export function digBlock(
  world: World, farm: Farm, bag: Inventory, feet: Cell, occupied: () => Cell[], cell: Cell, emit?: (event: DigEvent) => void,
): boolean {
  if (!canCollect(world, cell) || !withinPickReach(world, feet, cell)) return false;
  const [x, y, z] = cell;
  const supported = ([fx, fy, fz]: Cell) => fx === x && fy - 1 === y && fz === z;
  if (supported(feet) || occupied().some(supported)) return false;
  const here = world.get(...cell);
  if (isPlantBlock(here) || here === BlockId.AppleLeaves) {
    const result = farm.harvest(cell, bag);
    if (result.type === 'full') {
      const info = cropOf(here);
      emit?.({ type: 'full', id: yields(info?.kind ?? 'apple', info?.stage ?? 3)[0].id });
    }
    return result.type === 'harvested';
  }
  // A dug spring just goes: there is nothing to carry.
  if (here === BlockId.Spring) {
    world.set(...cell, BlockId.Air);
    emit?.({ type: 'drained', cell });
    return true;
  }
  const id = yieldOf(here);
  if (id === null) return false;
  if (bag.add(id, 1) === 0) {
    emit?.({ type: 'full', id });
    return false;
  }
  world.set(...cell, BlockId.Air);
  emit?.({ type: 'collected', id });
  if (here === BlockId.GemOre) emit?.({ type: 'gem' });
  return true;
}

export function placeBlock(
  world: World, bag: Inventory, feet: Cell, occupied: () => Cell[], cell: Cell, id: StackId,
): id is BlockId {
  if (isItemId(id) || !withinReach(feet, cell) || !canPlace(world, cell, occupied(), id)) return false;
  if (!bag.remove(id, 1)) return false;
  world.set(...cell, id);
  return true;
}

export function plantBlock(
  farm: Farm, bag: Inventory, feet: Cell, occupied: () => Cell[], cell: Cell, seed: StackId,
): boolean {
  return isItemId(seed) && ITEMS[seed].kind === 'seed' && withinReach(feet, cell) && farm.plant(cell, seed, occupied(), bag);
}

export function helpBlock(farm: Farm, feet: Cell, cell: Cell): boolean {
  return withinReach(feet, cell) && farm.help(cell)?.type === 'helped';
}
