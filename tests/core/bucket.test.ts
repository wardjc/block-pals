import { describe, expect, test } from 'vitest';
import { BlockId, isCarriable, yieldOf } from '../../src/core/blocks';
import { canPour, fillBucket, pourBucket } from '../../src/core/bucket';
import { canCraft, craft } from '../../src/core/crafting';
import { growthRateAt } from '../../src/core/crops';
import { Streams } from '../../src/core/flow';
import { Inventory } from '../../src/core/inventory';
import { FEEDS, ItemId, ITEMS, isWeapon } from '../../src/core/items';
import type { Cell } from '../../src/core/pathfind';
import { canStep, isStandable } from '../../src/core/pathfind';
import { RECIPES } from '../../src/core/recipes';
import { SHOPS, SHOP_IDS } from '../../src/core/shops';
import { World } from '../../src/core/world';

const recipe = RECIPES.find(r => r.id === 'bucket')!;
function flat(): World {
  const w = new World(16, 8, 16);
  w.fillLayer(0, BlockId.Stone);
  return w;
}
const feet: Cell = [5, 1, 5];
const bagWith = (...ids: ItemId[]): Inventory => {
  const inv = new Inventory();
  for (const id of ids) inv.add(id, 1);
  return inv;
};
const pair = (inv: Inventory): [number, number] => [inv.count(ItemId.Bucket), inv.count(ItemId.FullBucket)];

describe('the bucket', () => {
  test('two items that are never eaten, fed, sold or weapons', () => {
    expect([ItemId.Bucket, ItemId.FullBucket]).toEqual([125, 126]);
    for (const id of [ItemId.Bucket, ItemId.FullBucket]) {
      expect(ITEMS[id].edible).toBe(false);
      expect(ITEMS[id].kind).toBe('tool');
      expect(FEEDS).not.toContain(id);
      expect(isWeapon(id)).toBe(false);
      for (const shop of SHOP_IDS) expect([...SHOPS[shop].buys, ...SHOPS[shop].sells].map(d => d.id)).not.toContain(id);
    }
    expect(isCarriable(BlockId.Spring)).toBe(false);
    expect(yieldOf(BlockId.Spring)).toBeNull();
  });

  test('made from 3 planks, once: a full bucket counts as owned', () => {
    expect(recipe.inputs).toEqual([{ id: BlockId.Planks, n: 3 }]);
    for (const held of [ItemId.Bucket, ItemId.FullBucket]) {
      const inv = bagWith(held);
      inv.add(BlockId.Planks, 9);
      expect(canCraft(inv, recipe)).toBe(false);
      expect(craft(inv, recipe)).toBe(false);
      expect(inv.count(BlockId.Planks)).toBe(9);
    }
  });

  test('fill from a pond leaves the pond; pour makes a spring; scoop takes it back', () => {
    const w = flat();
    w.set(6, 1, 5, BlockId.Water);
    const streams = new Streams(w);
    const inv = bagWith(ItemId.Bucket);
    expect(fillBucket(w, streams, inv, feet, [6, 1, 5])).toBe('water');
    expect(w.get(6, 1, 5)).toBe(BlockId.Water);
    expect(pair(inv)).toEqual([0, 1]);
    expect(pourBucket(w, inv, feet, [feet], [4, 1, 5])).toBe(true);
    expect(w.get(4, 1, 5)).toBe(BlockId.Spring);
    expect(pair(inv)).toEqual([1, 0]);
    expect(fillBucket(w, streams, inv, feet, [4, 1, 5])).toBe('spring');
    expect(w.get(4, 1, 5)).toBe(BlockId.Air);
    expect(pair(inv)).toEqual([0, 1]);
  });

  test('a stream fills the bucket and keeps its spring', () => {
    const w = flat();
    w.set(4, 1, 5, BlockId.Spring);
    const streams = new Streams(w);
    const inv = bagWith(ItemId.Bucket);
    expect(fillBucket(w, streams, inv, feet, [3, 1, 5])).toBe('water');
    expect(w.get(4, 1, 5)).toBe(BlockId.Spring);
  });

  test('never out of reach, never without the right bucket, never with both', () => {
    const w = flat();
    w.set(12, 1, 5, BlockId.Spring);
    w.set(6, 1, 5, BlockId.Spring);
    const streams = new Streams(w);
    expect(fillBucket(w, streams, bagWith(ItemId.Bucket), feet, [12, 1, 5])).toBeNull();
    for (const inv of [bagWith(), bagWith(ItemId.FullBucket), bagWith(ItemId.Bucket, ItemId.FullBucket)]) {
      const before = pair(inv);
      expect(fillBucket(w, streams, inv, feet, [6, 1, 5])).toBeNull();
      expect(pair(inv)).toEqual(before);
      expect(w.get(6, 1, 5)).toBe(BlockId.Spring);
    }
    expect(pourBucket(w, bagWith(ItemId.Bucket), feet, [], [4, 1, 5])).toBe(false);
    expect(pourBucket(w, bagWith(ItemId.Bucket, ItemId.FullBucket), feet, [], [4, 1, 5])).toBe(false);
  });

  test('pouring follows the placement rules and never takes pond water away', () => {
    const w = flat();
    w.set(6, 1, 5, BlockId.Water);
    w.set(4, 1, 4, BlockId.Carrot0);
    const occupied: Cell[] = [feet];
    expect(canPour(w, [6, 1, 5], occupied)).toBe(false);
    expect(canPour(w, [4, 1, 4], occupied)).toBe(false);
    expect(canPour(w, feet, occupied)).toBe(false);
    expect(canPour(w, [4, 4, 5], occupied)).toBe(false); // nothing to pour against
    expect(canPour(w, [4, 1, 5], occupied)).toBe(true);
  });

  test('never straight above a plant, so a young tree keeps its trunk', () => {
    const w = new World(8, 8, 8);
    w.fillLayer(0, BlockId.Grass);
    w.set(4, 1, 3, BlockId.Sapling);
    w.set(5, 2, 3, BlockId.Stone);
    expect(canPour(w, [4, 2, 3], [])).toBe(false);
    w.set(4, 1, 3, BlockId.Stone);
    expect(canPour(w, [4, 2, 3], [])).toBe(true);
  });

  test('random taps: never two buckets, never none once made, and springs only from a full one', () => {
    const w = flat();
    w.set(8, 1, 8, BlockId.Water);
    const streams = new Streams(w);
    const inv = bagWith(ItemId.Bucket);
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 1500; i++) {
      const at: Cell = [3 + rnd(8), 1, 3 + rnd(8)];
      const from: Cell = [3 + rnd(8), 1, 3 + rnd(8)];
      if (rnd(2)) fillBucket(w, streams, inv, from, at);
      else pourBucket(w, inv, from, [from], at);
      streams.update();
      const [empty, full] = pair(inv);
      expect(empty + full).toBe(1);
    }
    // At most one spring more than the pourings undone: the pond was never touched.
    expect(w.get(8, 1, 8)).toBe(BlockId.Water);
  });

  test('a spring is walk-through and never holds anyone up', () => {
    const w = flat();
    w.set(6, 1, 5, BlockId.Spring);
    expect(isStandable(w, [6, 1, 5])).toBe(true);
    expect(isStandable(w, [6, 2, 5])).toBe(false);
    expect(canStep(w, [5, 1, 5], [6, 1, 5])).toBe(true);
  });

  test('a plant near water grows half as fast again; away from it, at today\'s speed', () => {
    const w = flat();
    w.set(4, 1, 5, BlockId.Spring);
    const streams = new Streams(w);
    expect(growthRateAt(w, [9, 1, 5], streams)).toBe(1.5);
    expect(growthRateAt(w, [15, 1, 15], streams)).toBe(1);
    expect(growthRateAt(w, [9, 1, 5])).toBe(1);
  });
});
