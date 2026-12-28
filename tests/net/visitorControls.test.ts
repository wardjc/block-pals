import { expect, test, vi } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { DINO_BLOCKS } from '../../src/core/dino';
import { STAR_BLOCKS } from '../../src/core/mythical';
import { World } from '../../src/core/world';
import { VisitorControls } from '../../src/game/visitorControls';
import type { VisitorSession } from '../../src/net/visitorSession';
import type { Cell } from '../../src/core/pathfind';

function controls() {
  const world = new World(16, 8, 16);
  world.fillLayer(0, BlockId.Dirt);
  const feet: Cell = [8, 1, 8];
  const session = {
    creatures: [],
    move: vi.fn().mockReturnValue(true),
    request: vi.fn().mockReturnValue(true),
    moveAcknowledged: 0,
    feet,
    bag: { count: () => 1, slots: () => [BlockId.Wood] },
  };
  return { world, session, input: new VisitorControls(session as unknown as VisitorSession, world, feet) };
}

test('visitors use the same input to dig or place, and ignore chests and prize blocks', () => {
  const { world, session, input } = controls();
  const hit = { cell: [8, 1, 9] as Cell, normal: [0, 0, -1] as Cell };
  input.selection = BlockId.Wood;
  for (const id of [BlockId.Chest, BlockId.ChestOpen, BlockId.StarBlock, ...STAR_BLOCKS, ...DINO_BLOCKS]) {
    world.set(...hit.cell, id);
    input.tap(hit, false);
    input.hold(hit, false, true);
    input.pad('place');
    input.pad('collect');
    expect(input.player.hasPath).toBe(false);
  }
  expect(session.request).not.toHaveBeenCalled();
  world.set(...hit.cell, BlockId.Stone);
  input.hold(hit, true, true);
  expect(session.request).not.toHaveBeenCalled();
  input.hold(hit, false, true);
  expect(session.request).toHaveBeenCalledWith('dig', hit.cell);
  world.set(...hit.cell, BlockId.Air);
  input.pad('place');
  expect(session.request).toHaveBeenCalledWith('place', hit.cell, BlockId.Wood);
  expect(world.get(...hit.cell)).toBe(BlockId.Air);
});

test('a refused move puts the local character back at the acknowledged feet', () => {
  const { session, input } = controls();
  input.player.setStick(0, 1);
  input.step(0.2);
  expect(session.move).toHaveBeenCalledExactlyOnceWith([8, 1, 9], 0);
  input.step(0.2);
  expect(session.move).toHaveBeenCalledTimes(1);
  session.moveAcknowledged = 1;
  input.step(0.2);
  expect(input.player.pos).toEqual({ x: 8.5, y: 1, z: 8.5 });
});
