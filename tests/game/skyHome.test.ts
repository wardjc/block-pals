import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { isStandable, pathTowards, type Cell } from '../../src/core/pathfind';
import { SKY_GROUND_FEET, generateSky } from '../../src/core/sky';
import { Game, type GameEvent } from '../../src/game/game';
import { Pal } from '../../src/game/pal';
import { SkyHome } from '../../src/game/skyHome';
import { archFits, archFront, archOpenGround, skyArchSpot } from '../../src/render/skyArch';

/** The sky as main.ts wires it. */
function play(seed = 2026) {
  const g = generateSky(seed);
  const { world, sky } = g;
  const game = new Game(g);
  let arch: Cell = skyArchSpot(world, sky.arch);
  const home = new SkyHome(world, () => (archFits(world, arch) && archOpenGround(world, arch) ? arch : (arch = skyArchSpot(world, sky.arch))));
  game.skyHome = home;
  const events: GameEvent[] = [];
  game.on(e => events.push(e));
  const stand = (c: Cell): void => { game.player.pos = { x: c[0] + 0.5, y: c[1], z: c[2] + 0.5 }; home.update(1, c, arch); };
  const canWalk = (): boolean => {
    const to = archFront(world, arch, game.player.pos);
    return pathTowards(world, game.player.feetCell(), to, () => true, 400_000, 4)?.distance === 0;
  };
  const byArch = (): void => {
    const f = game.player.feetCell();
    expect(isStandable(world, f)).toBe(true);
    expect(Math.max(Math.abs(f[0] - arch[0]), Math.abs(f[2] - arch[2]))).toBeLessThanOrEqual(1);
    expect(f[1]).toBe(arch[1]);
    expect(canWalk()).toBe(true);
    expect(archOpenGround(world, f), 'not in a pit').toBe(true);
  };
  return { ...g, game, home, events, stand, canWalk, byArch, arch: () => arch };
}
type Play = ReturnType<typeof play>;

function cutBridges({ world, sky }: Play): void {
  for (const b of sky.bridges) for (const [x, , z] of b.cells) for (let y = SKY_GROUND_FEET; y < world.sizeY; y++) world.set(x, y, z, BlockId.Air);
}
function cutSteps({ world, sky }: Play): void {
  const { bottom, top, width } = sky.stairs;
  const at = (i: number): number => Math.round((bottom[i] + top[i]) / 2);
  for (let x = at(0) - width - 2; x <= at(0) + width + 2; x++) for (let z = at(2) - width - 2; z <= at(2) + width + 2; z++) {
    for (let y = SKY_GROUND_FEET; y < world.sizeY; y++) if (world.get(x, y, z) === BlockId.Cloud) world.set(x, y, z, BlockId.Air);
  }
}

describe('Home in the sky', () => {
  it('from every outer island with the bridges and steps cut away, he is set down by the return arch', () => {
    const p = play();
    cutBridges(p); cutSteps(p);
    for (const isle of p.sky.islands.slice(1)) {
      p.stand(isle.centre);
      expect(p.canWalk(), isle.id).toBe(false);
      expect(p.game.homeOffered(), isle.id).toBe(true);
      expect(p.game.goHome()).toBe(true);
      p.byArch();
    }
  });
  it('from the cloud floor with the steps cut away', () => {
    const p = play();
    cutSteps(p);
    p.stand([5, SKY_GROUND_FEET, 5]);
    expect(p.canWalk()).toBe(false);
    expect(p.game.isDeep()).toBe(false);
    p.game.goHome();
    p.byArch();
  });
  it('with the arch front dug away, and with the whole arrival area built over', () => {
    for (const how of ['dig', 'build'] as const) {
      const p = play();
      const [ax, ay, az] = p.arch();
      for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) {
        if (how === 'build') p.world.set(ax + dx, ay + (Math.abs(dx + dz) % 2), az + dz, BlockId.Planks);
        else if (dz !== 0) for (let d = 1; d <= 4; d++) p.world.set(ax + dx, ay - d, az + dz, BlockId.Air);
      }
      p.stand(p.sky.islands[1].centre);
      p.game.goHome();
      p.byArch();
    }
  });
  it('never down in a trench he dug round the arch', () => {
    const p = play();
    const [ax, ay, az] = p.arch();
    for (let dx = -3; dx <= 3; dx++) for (const dz of [-3, -2, -1, 1, 2, 3]) for (let d = 1; d <= 3; d++) p.world.set(ax + dx, ay - d, az + dz, BlockId.Air);
    p.stand(p.sky.islands[2].centre);
    p.game.goHome();
    p.byArch();
    expect(p.game.player.pos.y).toBeGreaterThanOrEqual(ay);
  });
  it('is a safe cell even when nowhere at all has room for the arch', () => {
    const { world, sky } = generateSky(1);
    const [x, y, z] = sky.arch;
    for (let dz = -1; dz <= 1; dz++) world.set(x, y, z + dz, BlockId.Planks);
    expect(isStandable(world, new SkyHome(world, () => sky.arch).spot({ x, z }))).toBe(true);
  });
  it('hides only close to the arch with a way to walk there; a pit beside it shows it again', () => {
    const p = play();
    const [x, y, z] = p.arch();
    p.stand([x, y, z + 5]);
    expect(p.home.offered()).toBe(false);
    p.stand([x, y, z + 8]);
    expect(p.home.offered()).toBe(true);
    for (let d = 1; d <= 3; d++) p.world.set(x, y - d, z + 5, BlockId.Air);
    p.stand([x, y - 3, z + 5]);
    expect(p.home.offered()).toBe(true);
  });
  it('the pad button works there too, only while offered; the bag and the blocks stay as they were', () => {
    const p = play();
    let asked = 0;
    p.game.onHomeRequest = () => { asked++; };
    p.stand(p.sky.islands[2].centre);
    p.game.padAction('home');
    expect(asked).toBe(1);
    const [x, y, z] = p.arch();
    p.stand([x, y, z + 3]);
    p.game.padAction('home');
    expect(asked).toBe(1);
    p.game.inventory.add(BlockId.Diamond, 3);
    const before = JSON.stringify([p.game.inventory.toJSON(), p.world.edits()]);
    p.game.goHome();
    expect(JSON.stringify([p.game.inventory.toJSON(), p.world.edits()])).toBe(before);
  });
  it('Pip joins him without a word', () => {
    const p = play();
    p.stand(p.sky.islands[1].centre);
    const said: string[] = [];
    const pal = new Pal({ ...p.game.player.pos }, k => { said.push(String(k)); }, () => 0);
    p.game.on(e => pal.handle(e));
    p.game.goHome();
    pal.update(p.world, p.game.player, 1 / 30);
    expect(said).toEqual([]);
    expect(Math.hypot(pal.pos.x - p.game.player.pos.x, pal.pos.z - p.game.player.pos.z)).toBeLessThan(5);
    expect(p.events.at(-1)).toEqual({ type: 'homeLift', sky: true });
  });
});
