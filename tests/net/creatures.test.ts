import { expect, test } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { World } from '../../src/core/world';
import { Herd } from '../../src/game/animals';
import { GrumpSystem } from '../../src/game/grumps';
import { Pal } from '../../src/game/pal';
import { VisitCreatures } from '../../src/game/visitCreatures';
import { CreatureType } from '../../src/net/creatures';

test('nearby creatures are sampled from the real herd and Pip, with bounded precision', () => {
  const { source, herd } = fixture();
  const rows = source.nearby([12, 1, 12]);
  expect(rows.map(([type]) => type)).toEqual([CreatureType.Pip, CreatureType.Animal]);
  const previousX = rows[1][5];
  herd.animals[0].x += 0.1;
  expect(source.nearby([12, 1, 12])[1][5] - previousX).toBe(3);
  expect(source.nearby([80, 1, 80])).toEqual([]);
});

test('petting uses current reach and sight and leaves the wool or other gift alone', () => {
  const { world, source, herd } = fixture();
  const animal = herd.animals[0];
  expect(source.pet(CreatureType.Animal, 1000, [12, 1, 12])).toBe(false);
  expect(source.pet(CreatureType.Dino, animal.id, [12, 1, 12])).toBe(false);
  expect(source.pet(CreatureType.Animal, animal.id, [12, 1, 8])).toBe(false);
  expect(source.pet(CreatureType.Animal, animal.id, [12, 3, 12])).toBe(false);
  world.set(12, 1, 13, BlockId.Stone);
  world.set(12, 2, 13, BlockId.Stone);
  expect(source.pet(CreatureType.Animal, animal.id, [12, 1, 12])).toBe(false);
  world.set(12, 1, 13, BlockId.Air);
  world.set(12, 2, 13, BlockId.Air);
  expect(source.pet(CreatureType.Animal, animal.id, [12, 1, 12])).toBe(true);
  expect(animal.state).toBe('happy');
  expect(animal.giftIn).toBe(0);
});

function fixture() {
  const world = new World(96, 8, 96);
  world.fillLayer(0, BlockId.Dirt);
  const herd = new Herd(() => 0.4);
  herd.populate([[12, 1, 14]], { chicken: 0, cow: 0, sheep: 1, pig: 0 });
  const grumps = new GrumpSystem(() => 0.4, { x0: 0, x1: 18, z0: 0, z1: 18 }, new Set());
  const pal = new Pal({ x: 13, y: 1, z: 12 }, () => {});
  return { world, herd, source: new VisitCreatures(world, herd, null, grumps, pal) };
}

test('the visitor interpolates a new creature position and removes creatures that are out of range', async () => {
  const { Scene } = await import('three');
  const { VisitCreatureView } = await import('../../src/render/visitCreatures');
  const { source, herd } = fixture();
  const scene = new Scene();
  const view = new VisitCreatureView(scene);
  const first = source.nearby([12, 1, 12]);
  view.draw(first, 1 / 60, 0);
  const sheep = scene.children[1];
  const start = sheep.position.x;
  herd.animals[0].x += 1;
  const next = source.nearby([12, 1, 12]);
  view.draw(next, 1 / 60, 0.125);
  expect(sheep.position.x).toBeGreaterThan(start);
  expect(sheep.position.x).toBeLessThan(start + 1);
  for (let i = 0; i < 60; i++) view.draw(next, 1 / 60, 0.125 + i / 60);
  expect(sheep.position.x).toBeCloseTo(start + 1);
  view.draw([], 1 / 60, 2);
  expect(scene.children).toHaveLength(0);
});
