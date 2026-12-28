import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { ItemId } from '../../src/core/items';
import { busyHands, shopkeeperBox, shopkeeperFaced, shopkeeperHit, shopkeeperInSight } from '../../src/game/shopkeepers';
import { pickEntityAlongRay } from '../../src/input/entityPick';
import { resolveTap } from '../../src/input/tap';
import { World } from '../../src/core/world';

describe('tapping a shopkeeper', () => {
  const world = new World(32, 16, 32);
  const feet: [number, number, number] = [5, 1, 5];
  it('follows wherever they are standing now', () => {
    const player = { x: 5.5, y: 1, z: 5.5 };
    for (const at of [{ x: 7.5, y: 1, z: 5.5 }, { x: 5.2, y: 1, z: 8.1 }]) {
      const hit = shopkeeperHit('pebble', at, player);
      expect(hit.cell).toEqual([Math.floor(at.x), 1, Math.floor(at.z)]);
      expect(resolveTap(null, 'hand', feet, world, [], { shopHit: hit })).toEqual({ kind: 'shop', shop: 'pebble' });
      const box = shopkeeperBox('pebble', at);
      expect(pickEntityAlongRay({ x: at.x, y: 2, z: 0 }, { x: 0, y: 0, z: 1 }, [box], null)).toEqual({ type: 'shop', id: 1 });
    }
  });
  it('from further off, or another floor, walks over instead', () => {
    for (const at of [{ x: 15.5, y: 1, z: 5.5 }, { x: 6.5, y: 5, z: 5.5 }]) {
      expect(resolveTap(null, 'hand', feet, world, [], { shopHit: shopkeeperHit('bramble', at, { x: 5.5, y: 1, z: 5.5 }) }).kind).toBe('walk');
    }
  });
  it('a wall between them keeps the pad from opening the shop', () => {
    const walled = new World(16, 8, 16);
    const at = { x: 5.5, y: 1, z: 7.5 }, player = { x: 5.5, y: 1, z: 5.5 };
    expect(shopkeeperInSight(walled, at, player)).toBe(true);
    walled.set(5, 2, 6, BlockId.Planks);
    expect(shopkeeperInSight(walled, at, player)).toBe(false);
  });
  it('blocks, seeds and weapons go past a strolling shopkeeper; a hand or food does not', () => {
    for (const id of [BlockId.Planks, ItemId.CarrotSeed, ItemId.MagicWand]) expect(busyHands(id)).toBe(true);
    for (const id of ['hand', ItemId.Apple, ItemId.Coin] as const) expect(busyHands(id)).toBe(false);
  });
  it('the pad needs them close and in front', () => {
    const player = { x: 5.5, y: 1, z: 5.5 };
    expect(shopkeeperFaced({ x: 5.5, y: 1, z: 7 }, player, 0)).toBe(true);
    expect(shopkeeperFaced({ x: 5.5, y: 1, z: 7 }, player, Math.PI)).toBe(false);
    expect(shopkeeperFaced({ x: 5.5, y: 1, z: 9 }, player, 0)).toBe(false);
  });
});
