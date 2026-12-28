import { BlockId } from './blocks';
import { SKY_GROUND_FEET, type Cell3 } from './bounds';
import { DOOR_HEIGHT, type Facing, type Rect } from './houses';
import { isStandable } from './pathfind';
import type { SkyTown } from './skyTown';
import type { World } from './world';

interface SkeletonStand {
  /** Centre of the 5 x 3 floor, measured across and along the facing. */
  cell: Cell3;
  facing: Facing;
}

export interface FossilIsle {
  centre: Cell3;
  radius: number;
  home: { groundY: number; greetRect: Rect; facing: Facing; door: Cell3; stand: Cell3 };
  wizardSpot: Cell3;
  skeletons: [SkeletonStand, SkeletonStand, SkeletonStand];
  /** The straight cloud deck and its existing, walkable town landing cells. */
  bridge: { to: 'town'; cells: Cell3[]; join: Cell3[] };
}

const DIRECTIONS = [
  { dx: 1, dz: 0, facing: 'west' },
  { dx: -1, dz: 0, facing: 'east' },
  { dx: 0, dz: 1, facing: 'north' },
  { dx: 0, dz: -1, facing: 'south' },
] as const;
const MARGIN = 2;
const SHELL_HEIGHT = 7;

interface Site {
  centre: Cell3;
  radius: number;
  shore: Cell3;
  direction: typeof DIRECTIONS[number];
  length: number;
}

const inDisc = (centre: Cell3, radius: number, x: number, z: number): boolean =>
  (x - centre[0]) ** 2 + (z - centre[2]) ** 2 <= radius ** 2;

/** The town square already connects to the arch. Flood its flat floor once for all possible joins. */
function townFloor(world: World, town: SkyTown): Cell3[] {
  const { sizeX } = world;
  const seen = new Uint8Array(sizeX * world.sizeZ);
  const [x0, y, z0] = town.square;
  if (!isStandable(world, town.square)) return [];
  const cells = [town.square];
  seen[x0 + sizeX * z0] = 1;
  for (let head = 0; head < cells.length; head++) {
    const [x, , z] = cells[head];
    for (const { dx, dz } of DIRECTIONS) {
      const nx = x + dx;
      const nz = z + dz;
      const col = nx + sizeX * nz;
      if (seen[col] || !inDisc(town.centre, town.radius, nx, nz)) continue;
      seen[col] = 1;
      const next: Cell3 = [nx, y, nz];
      if (isStandable(world, next)) cells.push(next);
    }
  }
  return cells;
}

function findSite(world: World, town: SkyTown): Site | null {
  const { sizeX, sizeY, sizeZ, buffer } = world;
  const y = town.square[1];
  if (y - 6 < SKY_GROUND_FEET || y + SHELL_HEIGHT >= sizeY) return null;

  // Include overhangs, trees and the entire town when checking for empty columns.
  const layer = sizeX * sizeZ;
  const occupied = new Uint8Array(layer);
  for (let i = SKY_GROUND_FEET * layer; i < buffer.length; i++) {
    if (buffer[i] !== BlockId.Air) occupied[i % layer] = 1;
  }
  const stride = sizeX + 1;
  const rows = new Uint16Array(stride * sizeZ);
  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      const i = z * stride + x;
      rows[i + 1] = rows[i] + occupied[x + sizeX * z];
    }
  }

  const shorelines = new Map<string, { shore: Cell3; direction: Site['direction'] }>();
  for (const [x, , z] of townFloor(world, town)) {
    for (const direction of DIRECTIONS) {
      const { dx, dz } = direction;
      for (const side of [0, -1, 1]) {
        const sx = x + dz * side;
        const sz = z + dx * side;
        const bx = sx + dx;
        const bz = sz + dz;
        if (bx < MARGIN || bx >= sizeX - MARGIN || bz < MARGIN || bz >= sizeZ - MARGIN) continue;
        const mid = bx + sizeX * bz;
        const across = dz + sizeX * dx;
        if (occupied[mid - across] || occupied[mid] || occupied[mid + across]) continue;
        shorelines.set(`${sx},${sz},${dx},${dz}`, { shore: [sx, y, sz], direction });
      }
    }
  }

  for (const radius of [9, 8, 7]) {
    // Leave an air margin so the bridge is the single connection through to the town.
    const clearance = radius + 1;
    const reach = Array.from({ length: 2 * clearance + 1 }, (_, row) =>
      Math.floor(Math.sqrt(clearance ** 2 - (row - clearance) ** 2)));
    let best: Site | null = null;
    for (const { shore, direction } of shorelines.values()) {
      const { dx, dz } = direction;
      const [sx, , sz] = shore;
      const across = dz + sizeX * dx;
      for (let length = 1; !best || length < best.length; length++) {
        const bx = sx + length * dx;
        const bz = sz + length * dz;
        if (bx < MARGIN || bx >= sizeX - MARGIN || bz < MARGIN || bz >= sizeZ - MARGIN) break;
        const mid = bx + sizeX * bz;
        if (occupied[mid - across] || occupied[mid] || occupied[mid + across]) break;
        // The sides beside the join can touch the town's curved shore.
        if ([-2, 2].some(side => occupied[mid + side * across]
          && !inDisc(town.centre, town.radius, bx + side * dz, bz + side * dx))) break;
        for (const offset of [0, -1, 1, -2, 2, -3, 3]) {
          // Stop just before the first full-width island row. The slight offset lets the
          // deck meet a shore whose clearest landing is off the island's centre line.
          const rim = Math.floor(Math.sqrt(radius ** 2 - (Math.abs(offset) + 1) ** 2)) + 1;
          const x = bx + rim * dx + offset * dz;
          const z = bz + rim * dz + offset * dx;
          if (x < radius + MARGIN || x >= sizeX - radius - MARGIN
            || z < radius + MARGIN || z >= sizeZ - radius - MARGIN) continue;
          if (!reach.every((half, row) => {
            const rowStart = (z - clearance + row) * stride;
            return rows[rowStart + x - half] === rows[rowStart + x + half + 1];
          })) continue;
          best = { centre: [x, y, z], radius, shore, direction, length };
          break;
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/** Stamp the cave and courtyard in local coordinates, with the door facing the town. */
function stampHome(world: World, site: Site): Pick<FossilIsle, 'home' | 'wizardSpot' | 'skeletons'> {
  const [cx, y, cz] = site.centre;
  const { dx, dz, facing } = site.direction;
  const at = (u: number, v: number, h = 0): Cell3 => [cx + dz * u - dx * v, y + h, cz + dx * u - dz * v];
  const set = (u: number, v: number, h: number, id: BlockId): void => world.set(...at(u, v, h), id);

  // A hollow pale rock shell, a fossil here and there, with clipped corners and a stepped dome. Glass lights both sides of the room.
  for (let v = -5; v <= -1; v++) {
    for (let u = -3; u <= 3; u++) {
      const side = Math.abs(u) === 3;
      const end = v === -5 || v === -1;
      if (side && end) continue;
      const rim = side || end || (Math.abs(u) === 2 && v !== -3);
      const roof = rim ? 3 : Math.abs(u) <= 1 && v === -3 ? 6 : 4;
      set(u, v, -1, BlockId.Planks);
      for (let h = rim ? 0 : 3; h <= roof; h++) {
        const door = v === -1 && (u === -1 || u === 0) && h < DOOR_HEIGHT;
        if (door) continue;
        const window = side && v === -3 && (h === 1 || h === 2);
        const lamp = Math.abs(u) === 1 && v === -3 && h === 3;
        const lintel = v === -1 && (u === -1 || u === 0);
        set(u, v, h, lamp ? BlockId.Lamp : window ? BlockId.Glass : lintel ? BlockId.DoorFrame
          : (u + 2 * v + 3 * h) % 5 === 0 ? BlockId.FossilStone : BlockId.PathStone);
      }
    }
  }
  for (const u of [-3, 3]) {
    set(u, 0, 0, BlockId.Wood);
    set(u, 0, 1, BlockId.Lamp);
  }

  const stand = at(1, -3);
  const [ax, , az] = at(-3, -5);
  const [bx, , bz] = at(3, 2);
  const greetRect = { x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) };
  const skeleton = (u: number, v: number): SkeletonStand => {
    for (let dv = -1; dv <= 1; dv++) {
      for (let du = -2; du <= 2; du++) set(u + du, v + dv, -1, BlockId.PathStone);
    }
    return { cell: at(u, v), facing };
  };
  return {
    home: { groundY: y - 1, greetRect, facing, door: at(-1, -1), stand },
    wizardSpot: stand,
    skeletons: [skeleton(-4, 2), skeleton(0, 5), skeleton(4, 2)],
  };
}

/** Runs after the town, without drawing randomness or changing any existing blocks. */
export function stampFossilIsle(world: World, town: SkyTown): FossilIsle | null {
  const site = findSite(world, town);
  if (!site) return null;
  const { centre, radius, shore, direction: { dx, dz }, length } = site;
  const [cx, y, cz] = centre;
  for (let z = -radius; z <= radius; z++) {
    for (let x = -radius; x <= radius; x++) {
      const r2 = x ** 2 + z ** 2;
      if (r2 > radius ** 2) continue;
      const path = Math.abs(x * dz + z * dx) <= 1 && x * dx + z * dz <= 0;
      world.set(cx + x, y - 1, cz + z, path ? BlockId.PathStone : BlockId.Grass);
      const depth = Math.max(1, Math.round(5 * (1 - r2 / radius ** 2)));
      for (let d = 1; d <= depth; d++) world.set(cx + x, y - 1 - d, cz + z, d <= 2 ? BlockId.Dirt : BlockId.Stone);
    }
  }

  const [sx, , sz] = shore;
  const cells: Cell3[] = [];
  const join: Cell3[] = [];
  for (let along = 0; along <= length; along++) {
    for (let side = -1; side <= 1; side++) {
      const x = sx + dx * along + dz * side;
      const z = sz + dz * along + dx * side;
      if (along === 0) {
        if (inDisc(town.centre, town.radius, x, z) && isStandable(world, [x, y, z])) join.push([x, y, z]);
      } else {
        world.set(x, y - 1, z, BlockId.Cloud);
        world.set(x, y - 2, z, BlockId.Cloud);
        cells.push([x, y, z]);
      }
    }
  }
  return { centre, radius, ...stampHome(world, site), bridge: { to: 'town', cells, join } };
}

/** A saved column that can have been affected by the new island or bridge. */
export function inFossilIsle(fossil: FossilIsle, [x, , z]: Cell3): boolean {
  return inDisc(fossil.centre, fossil.radius, x, z)
    || fossil.bridge.cells.some(([bx, , bz]) => bx === x && bz === z);
}
