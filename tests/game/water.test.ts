// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from 'vitest';
import { BlockId, isCarriable } from '../../src/core/blocks';
import { Inventory } from '../../src/core/inventory';
import { digBlock } from '../../src/game/blockActions';
import { encode } from '../../src/net/protocol';
import { ItemId } from '../../src/core/items';
import type { Cell } from '../../src/core/pathfind';
import { LEGACY_SAVE_KEY, V2_SAVE_KEY, parseSave, serialise } from '../../src/core/save';
import { inspectSky, storeSky } from '../../src/core/skySave';
import { World } from '../../src/core/world';
import { Game, type GameEvent } from '../../src/game/game';
import { resolveHold, resolveTap } from '../../src/input/tap';

function make(): { game: Game; world: World; events: GameEvent[] } {
  const world = new World(32, 12, 32);
  world.fillLayer(0, BlockId.Stone);
  const game = new Game({ world, spawn: { x: 10.5, y: 1, z: 10.5 } });
  const events: GameEvent[] = [];
  game.on(e => events.push(e));
  return { game, world, events };
}
const feet: Cell = [10, 1, 10];
const ground = (x: number, z: number) => ({ cell: [x, 0, z] as Cell, normal: [0, 1, 0] as Cell });
const tap = (game: Game, hit: Parameters<typeof resolveTap>[0], extras = {}) =>
  resolveTap(hit, game.effectiveSelected(), game.player.feetCell(), game.world, game.occupied(), extras);

describe('taps with the bucket', () => {
  test('empty: water under the finger fills in reach, walks from further off; a chest comes first', () => {
    const { game, world } = make();
    game.inventory.add(ItemId.Bucket, 1);
    game.selected = ItemId.Bucket;
    expect(tap(game, ground(12, 10), { waterAt: [12, 1, 10] })).toEqual({ kind: 'fill', cell: [12, 1, 10] });
    expect(tap(game, ground(20, 10), { waterAt: [20, 1, 10] })).toEqual({ kind: 'walk', to: [20, 1, 10] });
    expect(tap(game, null, { waterAt: [12, 1, 10] })).toEqual({ kind: 'fill', cell: [12, 1, 10] });
    world.set(12, 1, 10, BlockId.Chest);
    expect(tap(game, { cell: [12, 1, 10], normal: [0, 1, 0] }, { waterAt: [11, 1, 10] }).kind).toBe('open');
  });

  test('full: pours on the ground or a side in reach, walks from further off', () => {
    const { game } = make();
    game.inventory.add(ItemId.FullBucket, 1);
    game.selected = ItemId.FullBucket;
    expect(tap(game, ground(12, 10))).toEqual({ kind: 'pour', cell: [12, 1, 10] });
    expect(tap(game, ground(20, 10))).toEqual({ kind: 'walk', to: [20, 1, 10] });
  });

  test('a bucket never takes a tap meant for someone or something', () => {
    const { game } = make();
    game.inventory.add(ItemId.FullBucket, 1);
    game.selected = ItemId.FullBucket;
    const hit = ground(11, 10);
    expect(tap(game, hit, { wizardHit: { dist: 1, cell: [11, 1, 10] } }).kind).toBe('talk');
    expect(tap(game, hit, { villagerHit: { who: 'fern', dist: 1, cell: [11, 1, 10] } }).kind).toBe('villager');
    expect(tap(game, hit, { animalHit: { id: 1, dist: 1 } }).kind).toBe('pet');
    expect(tap(game, hit, { archHit: true }).kind).toBe('arch');
  });
});

describe('the bucket in the game', () => {
  test('make, fill, pour, build in the stream, scoop it up', () => {
    const { game, world, events } = make();
    game.inventory.add(BlockId.Planks, 3);
    game.inventory.add(BlockId.Dirt, 1);
    world.set(12, 1, 10, BlockId.Water);
    expect(game.tryCraft('bucket')).toBe(true);
    expect(game.selected).toBe(ItemId.Bucket);
    game.applyIntent({ kind: 'fill', cell: [12, 1, 10] });
    expect(game.selected).toBe(ItemId.FullBucket);
    game.applyIntent({ kind: 'pour', cell: [8, 1, 10] });
    expect(world.get(8, 1, 10)).toBe(BlockId.Spring);
    expect(game.selected).toBe(ItemId.Bucket);
    expect(game.tryCraft('bucket')).toBe(false);
    game.streams.flush();
    expect(game.streams.at(9, 1, 10)).toBeDefined();
    game.selected = BlockId.Dirt;
    game.applyIntent({ kind: 'place', cell: [9, 1, 10] });
    expect(world.get(9, 1, 10)).toBe(BlockId.Dirt);
    game.streams.flush();
    expect(game.streams.at(9, 1, 10)).toBeUndefined();
    game.selected = ItemId.Bucket;
    game.applyIntent({ kind: 'fill', cell: [8, 1, 10] });
    expect(world.get(8, 1, 10)).toBe(BlockId.Air);
    expect(game.inventory.count(ItemId.FullBucket)).toBe(1);
    expect(events.map(e => e.type).filter(t => t !== 'collected')).toEqual(['crafted', 'filled', 'poured', 'placed', 'filled']);
  });

  test('digging a spring gives nothing, and the bucket is never placed, eaten or used up', () => {
    const { game, world, events } = make();
    world.set(11, 1, 10, BlockId.Spring);
    expect(resolveHold({ cell: [11, 1, 10], normal: [0, 1, 0] }, feet, world, []).kind).toBe('dig');
    game.applyIntent({ kind: 'dig', cell: [11, 1, 10] });
    expect(world.get(11, 1, 10)).toBe(BlockId.Air);
    expect(game.inventory.slots()).toEqual([]);
    expect(events.map(e => e.type)).toEqual(['drained']);
    for (const id of [ItemId.Bucket, ItemId.FullBucket]) {
      game.inventory.add(id, 1);
      game.selected = id;
      game.applyIntent({ kind: 'eat' });
      game.applyIntent({ kind: 'place', cell: [8, 1, 10] });
      game.applyIntent({ kind: 'plant', cell: [8, 1, 10] });
      expect(game.inventory.count(id)).toBe(1);
      expect(world.get(8, 1, 10)).toBe(BlockId.Air);
      game.inventory.remove(id, 1);
    }
  });

  test('the pad Place button fills from water in front and pours', () => {
    const { game, world } = make();
    game.player.heading = Math.PI / 2; // facing +x
    world.set(11, 1, 10, BlockId.Spring);
    game.inventory.add(ItemId.Bucket, 1);
    game.selected = ItemId.Bucket;
    game.padAction('place');
    expect(world.get(11, 1, 10)).toBe(BlockId.Air);
    game.padAction('place');
    expect(world.get(11, 1, 10)).toBe(BlockId.Spring);
    expect(game.inventory.count(ItemId.Bucket)).toBe(1);
  });

  test('a crop by a stream grows half as fast again', () => {
    const { game, world } = make();
    for (const x of [8, 22]) {
      world.set(x, 0, 10, BlockId.Farmland);
      game.inventory.add(ItemId.CarrotSeed, 1);
      expect(game.farm.plant([x, 1, 10], ItemId.CarrotSeed, [], game.inventory)).toBe(true);
    }
    world.set(8, 1, 12, BlockId.Spring);
    game.streams.flush();
    game.farm.advance(1000);
    const [wet, dry] = [8, 22].map(x => game.farm.records().crops.find(c => c.x === x)!.p);
    expect(wet).toBeCloseTo(dry * 1.5);
  });
});

describe('springs are saved like any block', () => {
  beforeEach(() => localStorage.clear());

  test('home and sky round trips, with no new fields and the old keys untouched', () => {
    localStorage.setItem(LEGACY_SAVE_KEY, 'old1');
    localStorage.setItem(V2_SAVE_KEY, 'old2');
    const { world, events } = make();
    const game = new Game({ world, spawn: { x: 50.5, y: 1, z: 50.5 } });
    world.set(4, 1, 4, BlockId.Spring);
    game.inventory.add(ItemId.FullBucket, 1);
    const data = serialise(game, 7, { ledToVillage: false, hints: ['bucketMade', 'firstPour', 'pondBucket'] });
    const read = parseSave(JSON.stringify(data))!;
    expect(read.edits).toContainEqual([4, 1, 4, BlockId.Spring]);
    expect(read.items).toEqual({ [ItemId.FullBucket]: 1 });
    expect(read.flags.hints).toEqual(['bucketMade', 'firstPour', 'pondBucket']);
    expect(Object.keys(data).sort()).toEqual(['edits', 'flags', 'gen', 'inventory', 'itemOrder', 'items', 'order', 'origin', 'player', 'savedAt', 'seed', 'version']);
    const sky = { version: 1 as const, gen: 1, seed: 7, edits: [[4, 30, 4, BlockId.Spring] as [number, number, number, number]], player: { x: 5.5, y: 31, z: 5.5 }, savedAt: 9 };
    expect(storeSky(localStorage, sky, data, game.inventory)).toBe(true);
    expect(inspectSky(localStorage.getItem('blockpals.sky.v1'))).not.toBeNull();
    expect(localStorage.getItem('blockpals.sky.v1')).toContain('[4,30,4,75]');
    expect(localStorage.getItem(LEGACY_SAVE_KEY)).toBe('old1');
    expect(localStorage.getItem(V2_SAVE_KEY)).toBe('old2');
  });
});

describe('play together', () => {
  test('a visitor can dig a spring (nothing for either bag) and can never place one', () => {
    const { game, world } = make();
    game.inventory.add(ItemId.Bucket, 1);
    world.set(11, 1, 10, BlockId.Spring);
    const visitor = new Inventory();
    expect(digBlock(world, game.farm, visitor, feet, () => [], [11, 1, 10])).toBe(true);
    expect(visitor.slots()).toEqual([]);
    expect(game.inventory.count(ItemId.Bucket)).toBe(1);
    expect(isCarriable(BlockId.Spring)).toBe(false);
    expect(() => encode({ type: 'intent', id: 1, action: 'place', cell: [60, 60, 60], held: BlockId.Spring })).toThrow();
    expect(() => encode({ type: 'patch', index: 0, edits: [[60, 60, 60, BlockId.Spring]] })).not.toThrow();
  });
});
