import { BlockId } from './blocks';
import type { Cell3 } from './bounds';
import { stampHouse, type HouseInfo } from './houses';
import { canStep, isStandable } from './pathfind';
import type { SkyIsland } from './sky';
import type { World } from './world';

export interface SkyTown {
  /** The island is a disc in x/z, centred on this feet cell. */
  centre: Cell3;
  radius: number;
  square: Cell3;
  /** One doorway feet cell and a standable spot inside each house. */
  houses: (Pick<HouseInfo, 'id' | 'groundY' | 'greetRect'> & { door: Cell3; stand: Cell3 })[];
  /** A three-wide deck to an old island. Each feet cell marks two cloud blocks below it. */
  bridge: { to: string; cells: Cell3[] };
}

const RADIUS = 15;
const MARGIN = 3;
/** Feet height on the cloud floor (SKY_GROUND_FEET in sky.ts, which imports this file). */
const FLOOR_FEET = 2;
const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

interface Site {
  x: number;
  z: number;
  dx: number;
  dz: number;
  distance: number;
  landing: Cell3;
  island: number;
}

/**
 * Steps from the arch to every feet cell he can walk to without going down to the cloud floor, the arch itself being 1 and
 * 0 meaning no way there (index x + sizeX * (z + sizeZ * y)).
 * One flood for all the candidate landings: a route search for each took about a second on some worlds.
 */
function stepsFrom(world: World, arch: Cell3): Uint16Array {
  const { sizeX, sizeY, sizeZ } = world;
  const seen = new Uint16Array(sizeX * sizeY * sizeZ);
  const at = ([x, y, z]: Cell3): number => x + sizeX * (z + sizeZ * y);
  const queue: Cell3[] = isStandable(world, arch) ? [arch] : [];
  if (queue.length > 0) seen[at(arch)] = 1;
  for (let head = 0; head < queue.length; head++) {
    const from = queue[head];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const to: Cell3 = [from[0] + dx, from[1] + dy, from[2] + dz];
          if (to[1] <= FLOOR_FEET || !world.inBounds(...to) || seen[at(to)] || !isStandable(world, to) || !canStep(world, from, to)) continue;
          seen[at(to)] = seen[at(from)] + 1;
          queue.push(to);
        }
      }
    }
  }
  return seen;
}

/** Find a vacant disc with a short, straight bridge to a walkable old island rim. */
function findSite(
  world: World, top: Int16Array, islandAt: Int8Array, islands: readonly SkyIsland[], arch: Cell3,
): Site {
  const { sizeX, sizeZ } = world;
  const stride = sizeX + 1;
  // Row totals make checking a whole empty disc cost only one lookup pair per row.
  const occupied = new Uint8Array(stride * sizeZ);
  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      occupied[z * stride + x + 1] = occupied[z * stride + x] + Number(top[x + sizeX * z] >= 0);
    }
  }
  const reach = Array.from({ length: 2 * RADIUS + 1 }, (_, row) =>
    Math.floor(Math.sqrt(RADIUS ** 2 - (row - RADIUS) ** 2)));
  // Prefer open sky between the town shore and the old islands' dinosaur wandering areas.
  const clearance = islands.map(({ centre: [x, , z], radius }) => ({ x, z, minDist2: (RADIUS + radius * 1.2 + 2) ** 2 }));
  const steps = stepsFrom(world, arch);
  let best: Site | undefined;
  let bestScore = Infinity;
  for (let z = RADIUS + MARGIN; z < sizeZ - RADIUS - MARGIN; z++) {
    for (let x = RADIUS + MARGIN; x < sizeX - RADIUS - MARGIN; x++) {
      const nearOldIsland = clearance.some(old => (x - old.x) ** 2 + (z - old.z) ** 2 < old.minDist2);
      // A site with clearance beats any closer site, even when its bridge has to run farther.
      const penalty = nearOldIsland ? sizeX + sizeZ : 0;
      if (RADIUS + 5 + penalty >= bestScore) continue;
      const vacant = reach.every((half, row) => {
        const offset = (z - RADIUS + row) * stride;
        return occupied[offset + x - half] === occupied[offset + x + half + 1];
      });
      if (!vacant) continue;
      for (const [dx, dz] of DIRECTIONS) {
        const across = dz + dx * sizeX;
        // Check the full strip, starting where its sides first leave the disc.
        for (let distance = RADIUS; distance + penalty < bestScore; distance++) {
          const bx = x + dx * distance;
          const bz = z + dz * distance;
          if (bx < MARGIN || bz < MARGIN || bx >= sizeX - MARGIN || bz >= sizeZ - MARGIN) break;
          const middle = bx + bz * sizeX;
          if (top[middle] < 0 && top[middle - across] < 0 && top[middle + across] < 0) continue;
          if (distance < RADIUS + 5) break;
          for (const side of [0, -1, 1]) {
            const index = middle + side * across;
            const island = islandAt[index];
            if (island < 0) continue;
            const landing: Cell3 = [bx + dz * side, top[index] + 1, bz + dx * side];
            const walk = steps[landing[0] + sizeX * (landing[2] + sizeZ * landing[1])];
            if (walk === 0) continue;
            // The nearest town on foot from the arch wins: the walk to the bridge, then the bridge itself.
            if (distance + penalty + walk >= bestScore) continue;
            best = { x, z, dx, dz, distance, landing, island };
            bestScore = distance + penalty + walk;
            break;
          }
          break;
        }
      }
    }
  }
  if (!best) throw new Error('the sky town could not be joined to an island');
  return best;
}

/** Stamp the town after the old sky is complete, without consuming any of its random draws. */
export function stampSkyTown(
  world: World, top: Int16Array, islandAt: Int8Array, islands: readonly SkyIsland[], arch: Cell3,
): SkyTown {
  const { x, z, dx, dz, distance, landing, island } = findSite(world, top, islandAt, islands, arch);
  const g = landing[1] - 1;
  for (let oz = -RADIUS; oz <= RADIUS; oz++) {
    for (let ox = -RADIUS; ox <= RADIUS; ox++) {
      const r2 = ox ** 2 + oz ** 2;
      if (r2 > RADIUS ** 2) continue;
      const paved = Math.abs(oz) <= 3 || Math.abs(ox) <= 3;
      world.set(x + ox, g, z + oz, paved ? BlockId.PathStone : BlockId.Grass);
      const depth = Math.max(1, Math.round(6 * (1 - r2 / RADIUS ** 2)));
      for (let d = 1; d <= depth; d++) world.set(x + ox, g - d, z + oz, d <= 2 ? BlockId.Dirt : BlockId.Stone);
    }
  }

  const cells: Cell3[] = [];
  for (let along = RADIUS; along < distance; along++) {
    for (let side = -1; side <= 1; side++) {
      if (along ** 2 + side ** 2 <= RADIUS ** 2) continue;
      const bx = x + dx * along + dz * side;
      const bz = z + dz * along + dx * side;
      world.set(bx, g, bz, BlockId.Cloud);
      world.set(bx, g - 1, bz, BlockId.Cloud);
      cells.push([bx, g + 1, bz]);
    }
  }

  const cottages: { id: HouseInfo['id']; west: boolean; north: boolean; wall: BlockId }[] = [
    { id: 'cottage', west: true, north: true, wall: BlockId.WoolYellow },
    { id: 'bakery', west: false, north: true, wall: BlockId.Bricks },
    { id: 'shop', west: true, north: false, wall: BlockId.WoolBlue },
    { id: 'farmhouse', west: false, north: false, wall: BlockId.Planks },
  ];
  const houses = cottages.map(({ id, west, north, wall }) => {
    const x0 = x + (west ? -10 : 4);
    const z0 = z + (north ? -10 : 4);
    const rect = { x0, z0, x1: x0 + 6, z1: z0 + 6 };
    const facing = north ? 'south' : 'north';
    const house = stampHouse(world, { id, rect, facing, wall }, g);
    // Clip the four outer corners below the stepped roof to soften the outline.
    for (const hx of [rect.x0, rect.x1]) {
      for (const hz of [rect.z0, rect.z1]) {
        for (let y = g + 1; y <= g + 5; y++) world.set(hx, y, hz, BlockId.Air);
      }
    }
    return { id: house.id, groundY: house.groundY, greetRect: house.greetRect, door: house.doorCells[0], stand: house.npcSpot };
  });

  for (const [ox, oz] of [[-3, -3], [3, 3], [-3, 3], [3, -3]]) {
    world.set(x + ox, g + 1, z + oz, BlockId.Wood);
    world.set(x + ox, g + 2, z + oz, BlockId.Lamp);
    world.set(x + ox * 3, g + 1, z + Math.sign(oz) * 2, ox < 0 ? BlockId.WoolRed : BlockId.WoolYellow);
  }
  for (const [ox, oz] of [[-12, -5], [12, 5], [5, -12]]) {
    for (let h = 1; h <= 3; h++) world.set(x + ox, g + h, z + oz, BlockId.Wood);
    for (let lz = -1; lz <= 1; lz++) {
      for (let lx = -1; lx <= 1; lx++) world.set(x + ox + lx, g + 4, z + oz + lz, BlockId.Leaves);
    }
    world.set(x + ox, g + 5, z + oz, BlockId.Leaves);
  }
  return { centre: [x, g + 1, z], radius: RADIUS, square: [x, g + 1, z], houses, bridge: { to: islands[island].id, cells } };
}

/** Whether the town's footprint includes the player's saved column. */
export function inSkyTown(town: SkyTown, [x, , z]: Cell3): boolean {
  return (x - town.centre[0]) ** 2 + (z - town.centre[2]) ** 2 <= town.radius ** 2
    || town.bridge.cells.some(([bx, , bz]) => bx === x && bz === z);
}

/** Near the town or its bridge, at walking height (never down on the cloud floor). */
export function nearSkyTown(town: SkyTown, [x, y, z]: Cell3): boolean {
  const [cx, cy, cz] = town.centre;
  if (Math.abs(y - cy) > 3) return false;
  const approach = 5;
  return (x - cx) ** 2 + (z - cz) ** 2 <= (town.radius + approach) ** 2
    || town.bridge.cells.some(([bx, , bz]) => (x - bx) ** 2 + (z - bz) ** 2 <= approach ** 2);
}
