import { describe, expect, it, vi } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { ItemId } from '../../src/core/items';
import { isStandable, type Cell } from '../../src/core/pathfind';
import { mulberry32 } from '../../src/core/rng';
import { World } from '../../src/core/world';
import { Game } from '../../src/game/game';
import { GrumpPlay, type PlayEnv } from '../../src/game/grumpPlay';

const ZONE = { x0: 4, z0: 4, x1: 36, z1: 30 };

function setup(saved?: ConstructorParameters<typeof GrumpPlay>[0]['saved'], plant = true, avoid = new Set<string>()) {
  const world = new World(48, 10, 40);
  for (let x = 0; x < 48; x++) for (let z = 0; z < 40; z++) world.set(x, 0, z, BlockId.Grass);
  world.clearEdits();
  world.markClean();
  const game = new Game({ world, spawn: { x: 20.5, y: 1, z: 12.5 } });
  if (plant) {
    game.inventory.add(ItemId.WheatSeed, 1);
    game.farm.plant([20, 1, 15], ItemId.WheatSeed, []);
  }
  const play = new GrumpPlay({ game, world, zone: ZONE, avoid, rng: mulberry32(3), level: 1, saved });
  const player = { x: 5.5, y: 1, z: 5.5 };
  const env = (over: Partial<PlayEnv> = {}): PlayEnv => ({
    player, occupied: [], overlayOpen: false, paused: false, deep: false, ...over,
  });
  return { world, game, play, player, env };
}
const run = (t: ReturnType<typeof setup>, seconds: number, over: Partial<PlayEnv> = {}): void => {
  for (let s = 0; s < seconds; s += 0.5) t.play.update(0.5, t.env(over));
};

describe('GrumpPlay', () => {
  it('the first grump arrives after 45 s near the farm with a crop planted, 8 or more blocks from him', () => {
    const t = setup();
    t.player.x = 20.5; t.player.z = 28.5;
    run(t, 44);
    expect(t.play.system.grumps.length).toBe(0);
    run(t, 3);
    expect(t.play.system.grumps.length).toBe(1);
    const g = t.play.system.grumps[0];
    expect(Math.hypot(g.x - t.player.x, g.z - t.player.z)).toBeGreaterThanOrEqual(8);
  });

  it('no spawn with no planted crop, far from the farm, in the caves, or with a menu open or the game paused', () => {
    for (const over of [{}, { deep: true }, { overlayOpen: true }, { paused: true }]) {
      const t = setup(undefined, Object.keys(over).length > 0);
      t.player.x = 20.5; t.player.z = 28.5;
      run(t, 600, over);
      expect(t.play.system.grumps.length, JSON.stringify(over)).toBe(0);
      expect(t.play.spawner.state().timer).toBe(0);
    }
    const far = setup();
    far.player.x = 20.5; far.player.z = 100;
    run(far, 600);
    expect(far.play.system.grumps.length).toBe(0);
  });

  it.each(['building', 'digging'])('rechecks a cached border site after %s', edit => {
    const site: Cell = [36, 1, 30];
    const avoid = new Set<string>();
    for (let x = ZONE.x0; x <= ZONE.x1; x++) {
      for (let z = ZONE.z0; z <= ZONE.z1; z++) {
        if (x !== site[0] || z !== site[2]) avoid.add(`${x},${z}`);
      }
    }
    const t = setup({ grumps: [], friends: [], stats: [0, 45, 45, 0] }, true, avoid);
    expect(t.play.update(0.5, t.env({ occupied: [site] })).spawned).toBeNull();
    t.world.set(36, edit === 'building' ? 1 : 0, 30, edit === 'building' ? BlockId.Stone : BlockId.Air);
    const result = t.play.update(0.5, t.env()).spawned;
    if (edit === 'digging') expect(result).toBeNull();
    else {
      expect(result?.y).toBe(2);
      expect(isStandable(t.world, [36, result!.y, 30])).toBe(true);
    }
    if (!result) {
      t.world.set(36, 0, 30, BlockId.Grass);
      expect(t.play.update(0.5, t.env()).spawned?.y).toBe(1);
    }
  });

  it('skips plant reads underground without visitors or behind a menu, and reuses the active snapshot', () => {
    const t = setup();
    const farm = t.game.farm;
    const cells = farm.plantCells();
    const plantCells = vi.spyOn(farm, 'plantCells');
    const map = vi.spyOn(cells, 'map');
    run(t, 2, { deep: true });
    run(t, 2, { overlayOpen: true });
    expect(plantCells).not.toHaveBeenCalled();
    run(t, 2);
    expect(map).not.toHaveBeenCalled();
    t.play.system.spawn([20, 1, 14], 'jelly');
    run(t, 2);
    expect(map).toHaveBeenCalledTimes(1);
    expect(farm.plantCells()).toBe(cells);
    map.mockRestore();
    farm.harvest([20, 1, 15]);
    expect(farm.plantCells()).toEqual([]);
    expect(farm.plantCells()).not.toBe(cells);
  });

  it('a menu open pauses everything: grumps stand still, friend jobs and spawns wait', () => {
    const t = setup();
    t.player.x = 20.5; t.player.z = 28.5;
    run(t, 50);
    const g = t.play.system.grumps[0];
    const at = [g.x, g.z];
    run(t, 100, { overlayOpen: true });
    expect([g.x, g.z]).toEqual(at);
  });

  it('at most 1 grump without a weapon and 3 with one', () => {
    const t = setup();
    t.player.x = 20.5; t.player.z = 28.5;
    run(t, 1000);
    expect(t.play.system.grumps.length).toBe(1);
    t.game.inventory.add(ItemId.MagicWand, 1);
    run(t, 2000);
    expect(t.play.system.grumps.length).toBe(3);
  });

  it('save and restore keep grumps, friends, the counter and the spawner timer', () => {
    const t = setup();
    t.player.x = 20.5; t.player.z = 28.5;
    run(t, 50);
    t.game.cheered = 7;
    const f = t.play.system.makeFriend(t.play.system.grumps[0].id);
    run(t, 20);
    const saved = t.play.saved();
    expect(saved.stats[0]).toBe(7);
    expect(saved.friends.length).toBe(1);
    expect(saved.stats[3]).toBe(1); // the first grump has been met
    const u = setup(saved);
    expect(u.game.cheered).toBe(7);
    expect(u.play.system.friends.length).toBe(1);
    expect(u.play.system.friends[0].kind).toBe(f.kind);
    expect(u.play.spawner.state().first).toBe(false);
    expect(u.play.spawner.state().timer).toBe(saved.stats[1]);
  });

  it('friend jobs help a growing plant through Farm.help every 240 s of play time', () => {
    const t = setup(undefined, false);
    t.game.inventory.add(ItemId.WheatSeed, 1);
    expect(t.game.farm.plant([20, 1, 15], ItemId.WheatSeed, [])).toBe(true);
    t.play.system.makeFriend(t.play.system.spawn([20, 1, 14], 'jelly').id);
    t.player.x = 5.5; t.player.z = 5.5;
    const helped: string[] = [];
    t.game.farm.onEvent(e => { if (e.type === 'helped') helped.push(e.type); });
    run(t, 239);
    expect(helped.length).toBe(0);
    run(t, 3);
    expect(helped.length).toBe(1);
  });
});
