import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { SKY_GEN } from '../../src/core/bounds';
import { stampFossilIsle, type FossilIsle } from '../../src/core/fossilIsle';
import { canStep, findPath, isStandable, type Cell } from '../../src/core/pathfind';
import { generateSky, SKY_GROUND_FEET } from '../../src/core/sky';
import type { SkyTown } from '../../src/core/skyTown';
import { World } from '../../src/core/world';
import gen1Hashes from './skyGen1Hashes.json';
import gen2Hashes from './skyGen2Hashes.json';

const cases = gen1Hashes as [number, string][];
const NODES = 200_000;
const currentCases = gen2Hashes as [number, string][];
const worlds = new Map(currentCases.map(([seed]) => [seed, generateSky(seed)]));
const generated = cases.map(([seed]) => worlds.get(seed)!);

function withoutFossil(world: World, fossil: FossilIsle | null): Uint8Array {
  const bytes = world.buffer.slice();
  if (!fossil) return bytes;
  const [cx, , cz] = fossil.centre;
  const { radius } = fossil;
  const clear = (x: number, y: number, z: number) => { bytes[x + world.sizeX * (z + world.sizeZ * y)] = BlockId.Air; };
  for (let z = cz - radius; z <= cz + radius; z++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if ((x - cx) ** 2 + (z - cz) ** 2 > radius ** 2) continue;
      for (let y = SKY_GROUND_FEET; y < world.sizeY; y++) clear(x, y, z);
    }
  }
  for (const [x, y, z] of fossil.bridge.cells) {
    clear(x, y - 1, z);
    clear(x, y - 2, z);
  }
  return bytes;
}

it('keeps all generation 1 cells outside the town additions and keeps the original island layout', () => {
  expect(cases.length).toBeGreaterThanOrEqual(60);
  for (const [i, [seed, expected]] of cases.entries()) {
    const { world, sky: { town, fossil, ...sky }, spawn, outer } = generated[i];
    expect(town, String(seed)).toBeDefined();
    const [cx, , cz] = town.centre;
    const { radius, bridge } = town;
    const cells = withoutFossil(world, fossil);
    const clear = (x: number, y: number, z: number) => { cells[x + world.sizeX * (z + world.sizeZ * y)] = BlockId.Air; };
    // Generation 1 was hashed in full. Removing the additions must recover those exact bytes.
    for (let z = cz - radius; z <= cz + radius; z++) {
      for (let x = cx - radius; x <= cx + radius; x++) {
        if ((x - cx) ** 2 + (z - cz) ** 2 > radius ** 2) continue;
        for (let y = SKY_GROUND_FEET; y < world.sizeY; y++) clear(x, y, z);
      }
    }
    for (const [x, y, z] of bridge.cells) {
      clear(x, y - 1, z);
      clear(x, y - 2, z);
    }
    const actual = createHash('sha256').update(cells)
      .update(JSON.stringify({ sky, spawn, trees: outer.trees })).digest('hex');
    expect(actual, String(seed)).toBe(expected);
  }
});

it('joins the paved square, four house interiors and their stand cells to the return arch both ways', () => {
  for (const [i, [seed]] of cases.entries()) {
    const { world, sky: { arch, town } } = generated[i];
    expect(town, String(seed)).toBeDefined();
    const { centre, square, houses, bridge } = town;
    expect(houses).toHaveLength(4);
    expect(new Set(houses.map(h => h.id)).size).toBe(4);
    expect(world.get(square[0], square[1] - 1, square[2])).toBe(BlockId.PathStone);
    const deck = new Set(bridge.cells.map(([x, , z]) => `${x},${z}`));
    const flatRows = bridge.cells.filter(([x, , z]) =>
      (deck.has(`${x - 1},${z}`) && deck.has(`${x + 1},${z}`))
      || (deck.has(`${x},${z - 1}`) && deck.has(`${x},${z + 1}`)));
    expect(flatRows.length, String(seed)).toBeGreaterThanOrEqual(4);
    expect(findPath(world, arch, square, NODES), `${seed} to the square`).not.toBeNull();
    expect(findPath(world, square, arch, NODES), `${seed} back to the arch`).not.toBeNull();
    const targets: Cell[] = [centre];
    for (const { door, stand } of houses) {
      const [x, y, z] = door;
      const inside: Cell = [x, y, z + Math.sign(stand[2] - z)];
      expect(inside).not.toEqual(door);
      expect(inside).not.toEqual(stand);
      expect(world.get(stand[0], stand[1] + 4, stand[2])).not.toBe(BlockId.Air);
      for (let dy = 0; dy < 3; dy++) {
        expect(world.get(x, y + dy, z)).toBe(BlockId.Air);
        expect(world.get(x + 1, y + dy, z)).toBe(BlockId.Air);
        expect(world.get(inside[0], y + dy, inside[2])).toBe(BlockId.Air);
      }
      targets.push(door, inside, stand);
    }
    for (const cell of bridge.cells) expect(isStandable(world, cell), `${seed} deck ${cell}`).toBe(true);
    for (const cell of targets) {
      expect(findPath(world, square, cell), `${seed} to ${cell}`).not.toBeNull();
      expect(findPath(world, cell, square), `${seed} from ${cell}`).not.toBeNull();
    }
  }
});

it('keeps the town and bridge above the cloud floor and inside the edges', () => {
  for (const [i, [seed]] of cases.entries()) {
    const { world, sky: { town } } = generated[i];
    expect(town, String(seed)).toBeDefined();
    const [cx, , cz] = town.centre;
    const { radius, bridge } = town;
    expect(world.get(cx, SKY_GROUND_FEET, cz)).toBe(BlockId.Air);
    for (const [x, y, z] of bridge.cells) {
      expect(x > 0 && z > 0 && x < world.sizeX - 1 && z < world.sizeZ - 1, String(seed)).toBe(true);
      expect(y - 2, String(seed)).toBeGreaterThan(SKY_GROUND_FEET);
      expect(y + 1, String(seed)).toBeLessThan(world.sizeY - 1);
      expect(world.get(x, y - 1, z)).toBe(BlockId.Cloud);
      expect(world.get(x, y - 2, z)).toBe(BlockId.Cloud);
    }
    const layer = world.sizeX * world.sizeZ;
    for (let j = 0; j < world.buffer.length; j++) {
      const y = Math.floor(j / layer);
      const x = j % world.sizeX;
      const z = Math.floor(j / world.sizeX) % world.sizeZ;
      if (y < SKY_GROUND_FEET) {
        if (world.buffer[j] !== BlockId.CloudFloor) throw new Error(`${seed}: cloud floor changed at ${x},${y},${z}`);
      } else if (x === 0 || z === 0 || x === world.sizeX - 1 || z === world.sizeZ - 1 || y === world.sizeY - 1
        || (y === SKY_GROUND_FEET && (x - cx) ** 2 + (z - cz) ** 2 <= radius ** 2)) {
        if (world.buffer[j] !== BlockId.Air) throw new Error(`${seed}: block at the boundary at ${x},${y},${z}`);
      }
    }
  }
});

it('leaves the cloud steps clear and stays within an easy walk of the arch, on many worlds', () => {
  const walks: number[] = [];
  for (const seed of [2026, ...Array.from({ length: 80 }, (_, i) => i + 500)]) {
    const { world, sky } = worlds.get(seed) ?? generateSky(seed);
    expect(findPath(world, sky.stairs.bottom, sky.arch, 200_000), `steps ${seed}`).not.toBeNull();
    const { cells } = sky.town.bridge;
    for (let y = sky.stairs.bottom[1]; y <= sky.stairs.top[1] + 3; y++) {
      for (let z = sky.stairs.top[2]; z <= sky.stairs.bottom[2]; z++) {
        expect(cells.some(([bx, by, bz]) => bx === sky.stairs.top[0] && by === y && bz === z), `bridge over steps ${seed}`).toBe(false);
      }
    }
    walks.push(findPath(world, sky.arch, sky.town.square, 200_000)!.length);
  }
  expect(walks[0]).toBeLessThan(50);
  expect(Math.max(...walks)).toBeLessThan(150);
}, 120_000);


it('keeps the full generation 2 world and layout outside the new footprint', () => {
  expect(SKY_GEN).toBe(3);
  expect(currentCases.length).toBeGreaterThanOrEqual(60);
  for (const [seed, expected] of currentCases) {
    const { world, sky: { fossil, ...sky }, spawn, outer } = worlds.get(seed)!;
    expect(fossil, String(seed)).not.toBeNull();
    // Generation 2 was hashed before the new generator. Its bytes must be recovered from air,
    // including at the far end of the bridge; the existing town landing itself is untouched.
    const actual = createHash('sha256').update(withoutFossil(world, fossil))
      .update(JSON.stringify({ sky, spawn, trees: outer.trees })).digest('hex');
    expect(actual, String(seed)).toBe(expected);
  }
});

it('joins the town to a walkable cave and three unobstructed display stands', () => {
  const directions = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
  for (const [seed, { world, sky }] of worlds) {
    const { centre, radius, home, wizardSpot, skeletons, bridge } = sky.fossil!;
    expect(radius, String(seed)).toBeGreaterThanOrEqual(7);
    expect(radius, String(seed)).toBeLessThanOrEqual(9);
    expect(bridge.to).toBe('town');
    expect(bridge.join.length).toBeGreaterThanOrEqual(1);
    const [dx, dz] = directions[home.facing];
    const [firstX, jy, firstZ] = bridge.cells[1];
    const jx = firstX + dx;
    const jz = firstZ + dz;
    expect(bridge.cells.length % 3).toBe(0);
    for (const [i, [x, y, z]] of bridge.cells.entries()) {
      const along = Math.floor(i / 3) + 1;
      const side = i % 3 - 1;
      expect([x, y, z]).toEqual([jx - dx * along - dz * side, jy, jz - dz * along - dx * side]);
      expect(world.get(x, y - 1, z)).toBe(BlockId.Cloud);
      expect(world.get(x, y - 2, z)).toBe(BlockId.Cloud);
      expect(isStandable(world, [x, y, z])).toBe(true);
      if (along > 1) expect(canStep(world, bridge.cells[i - 3], [x, y, z])).toBe(true);
      expect(world.inBounds(x, y - 2, z) && y - 2 >= SKY_GROUND_FEET).toBe(true);
    }
    for (const [x, y, z] of bridge.join) {
      expect(canStep(world, [x, y, z], [x - dx, y, z - dz])).toBe(true);
      expect(Math.hypot(x - sky.town.centre[0], z - sky.town.centre[2])).toBeLessThanOrEqual(sky.town.radius);
    }

    const [x, y, z] = home.door;
    const otherDoor: Cell = [x - dz, y, z - dx];
    for (const [bx, by, bz] of [home.door, otherDoor]) {
      expect(canStep(world, [bx + dx, by, bz + dz], [bx, by, bz])).toBe(true);
      for (let h = 0; h < 3; h++) {
        expect(world.get(bx, by + h, bz)).toBe(BlockId.Air);
        expect(world.get(bx - dx, by + h, bz - dz)).toBe(BlockId.Air);
      }
    }
    expect(home.groundY).toBe(y - 1);
    expect(wizardSpot).toEqual(home.stand);
    for (let h = 0; h < 3; h++) expect(world.get(wizardSpot[0], y + h, wizardSpot[2])).toBe(BlockId.Air);
    expect(world.get(wizardSpot[0], y + 3, wizardSpot[2])).toBe(BlockId.Lamp);
    const path = findPath(world, sky.arch, home.stand, NODES, ([, py]) => py > SKY_GROUND_FEET);
    expect(path?.some(([px, , pz]) => (px === x && pz === z) || (px === otherDoor[0] && pz === otherDoor[2])), String(seed)).toBe(true);
    expect(findPath(world, home.stand, sky.arch, NODES, ([, py]) => py > SKY_GROUND_FEET), String(seed)).not.toBeNull();

    expect(skeletons).toHaveLength(3);
    const stands = new Set<string>();
    for (const { cell: [sx, sy, sz], facing } of skeletons) {
      const [fx, fz] = directions[facing];
      for (let along = -1; along <= 1; along++) {
        for (let across = -2; across <= 2; across++) {
          const bx = sx + along * fx + across * fz;
          const bz = sz + along * fz + across * fx;
          const key = `${bx},${bz}`;
          expect(stands.has(key), String(seed)).toBe(false);
          stands.add(key);
          expect(world.get(bx, sy - 1, bz)).toBe(BlockId.PathStone);
          for (let h = sy; h < world.sizeY; h++) {
            if (world.get(bx, h, bz) !== BlockId.Air) throw new Error(`${seed}: stand obstructed at ${bx},${h},${bz}`);
          }
        }
      }
      expect(findPath(world, centre, [sx, sy, sz]), String(seed)).not.toBeNull();
    }
  }
});

it.each([[21, 8], [19, 7], [17, null]])('tries smaller islands or leaves the world intact in a %i-wide slot', (sizeZ, radius) => {
  const world = new World(38, 24, sizeZ);
  world.beginBulk();
  world.fillLayer(0, BlockId.CloudFloor);
  world.fillLayer(1, BlockId.CloudFloor);
  const cz = Math.floor(sizeZ / 2);
  const town: SkyTown = {
    centre: [5, 11, cz], square: [5, 11, cz], radius: 4, houses: [], bridge: { to: 'main', cells: [] },
  };
  for (let z = cz - 1; z <= cz + 1; z++) {
    for (let x = 3; x <= 7; x++) world.set(x, 10, z, BlockId.PathStone);
  }
  const before = world.buffer.slice();
  const fossil = stampFossilIsle(world, town);
  expect(fossil?.radius ?? null).toBe(radius);
  if (fossil) expect(fossil.bridge.cells).toHaveLength(6);
  else expect(Buffer.compare(before, world.buffer)).toBe(0);
  world.endBulk();
});
