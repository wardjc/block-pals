import { BlockId } from './blocks';
import { EMPTY_CAVES } from './caves';
import { SKY_GROUND_FEET, SKY_WORLD, type Cell3 } from './bounds';
import { stampFossilIsle, type FossilIsle } from './fossilIsle';
import { mulberry32, valueNoise2D } from './rng';
import { stampSkyTown, type SkyTown } from './skyTown';
import { emptyTower } from './tower';
import type { VillageLayout } from './village';
import { World } from './world';
import type { GeneratedWorld } from './worldgen';

/**
 * The second land (the sky islands), 128 x 68 x 128. Bright and gentle: a main island with the
 * return arch, at least six more, all joined by wide cloud bridges, and under everything a solid
 * cloud floor with wide cloud steps up to the main island, so he can never fall out of the world
 * or be stuck. Deterministic: only the seed (never the clock) decides anything.
 */
export interface SkyIsland { id: string; centre: Cell3; radius: number }
export interface SkyBridge { from: string; to: string; cells: Cell3[] }
export interface SkyLayout {
  town: SkyTown;
  fossil: FossilIsle | null;
  /** Feet cell in front of the return arch (the arch is drawn there, facing +z). */
  arch: Cell3;
  /** The main island first; centre is a standable feet cell. */
  islands: SkyIsland[];
  /** Standable feet cells for the friendly dinosaurs. */
  dinoSpawns: Cell3[];
  /** The deck of each bridge: feet cells, at least 3 wide. */
  bridges: SkyBridge[];
  /** The cloud steps: `bottom` on the cloud floor, `top` where they meet the main island. */
  stairs: { bottom: Cell3; top: Cell3; width: number };
  /** The flat, clear area round the arch and the arrival spot (the arch needs the air above it too). */
  clear: { x0: number; z0: number; x1: number; z1: number; y0: number; y1: number };
}

/** The cloud floor: y 0 and 1 across the whole land (feet stand at y 2). */
export const SKY_FLOOR_TOP = 1;
export { SKY_GROUND_FEET };

const MAIN = { cx: 64, cz: 64, radius: 17, top: 12 };
const STAIR_HALF = { lo: 2, hi: 1 }; // columns cx - 2 .. cx + 1: four wide
const MARGIN = 3;
const MIN_TOP = 10;
const MAX_TOP = 30;

interface Bump { x: number; z: number; r: number }
interface Isle {
  id: string; cx: number; cz: number; r: number; top: number; noise: (x: number, z: number) => number; bumps: Bump[];
}
interface Bridge { a: number; b: number; sExit: number; sEnter: number; len: number }
interface Plan { isles: Isle[]; bridges: Bridge[] }

/** Sixteen compass directions as plain numbers, so no engine's sin or cos can change a layout. */
const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [0.9239, 0.3827], [0.7071, 0.7071], [0.3827, 0.9239], [0, 1], [-0.3827, 0.9239], [-0.7071, 0.7071], [-0.9239, 0.3827],
  [-1, 0], [-0.9239, -0.3827], [-0.7071, -0.7071], [-0.3827, -0.9239], [0, -1], [0.3827, -0.9239], [0.7071, -0.7071], [0.9239, -0.3827],
];

/** Normalised distance from an island's middle: 1 or less is inside it. The rim wobbles with seeded noise. */
function reach(i: Isle, x: number, z: number): number {
  const dx = x - i.cx;
  const dz = z - i.cz;
  return Math.sqrt(dx * dx + dz * dz) / (i.r * (0.9 + 0.2 * i.noise(x / 5, z / 5)));
}

function rise(i: Isle, x: number, z: number): number {
  let best = 0;
  for (const b of i.bumps) {
    const d = Math.sqrt((x - b.x) ** 2 + (z - b.z) ** 2);
    best = Math.max(best, d <= b.r / 2 ? 2 : d <= b.r ? 1 : 0);
  }
  return best;
}

/** The corridor kept clear for the cloud steps (south of the main island). */
const inStairCorridor = (x: number, z: number, margin: number): boolean =>
  x >= MAIN.cx - STAIR_HALF.lo - margin && x <= MAIN.cx + STAIR_HALF.hi + margin && z >= MAIN.cz;

/** Where a line from island a's middle to island b's leaves a and reaches b, in blocks along the line. */
function gapBetween(a: Isle, b: Isle): { sExit: number; sEnter: number; len: number } | null {
  const dx = b.cx - a.cx;
  const dz = b.cz - a.cz;
  const dist = Math.sqrt(dx * dx + dz * dz);
  let sExit = -1;
  let sEnter = -1;
  for (let s = 0; s <= dist; s += 0.25) {
    const x = a.cx + (dx * s) / dist;
    const z = a.cz + (dz * s) / dist;
    if (sExit < 0 && reach(a, x, z) > 1) sExit = s;
    if (reach(b, x, z) <= 1) { sEnter = s; break; }
  }
  if (sExit < 0 || sEnter < 0 || sEnter <= sExit) return null;
  return { sExit, sEnter, len: sEnter - sExit };
}

interface DeckColumn { x: number; z: number; y: number }

/** The columns of one bridge (not the ones inside an island), or null when it would cut another island or a corridor. */
function deckOf(isles: Isle[], br: Bridge): DeckColumn[] | null {
  const a = isles[br.a];
  const b = isles[br.b];
  const dx = b.cx - a.cx;
  const dz = b.cz - a.cz;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const ux = dx / dist;
  const uz = dz / dist;
  const out: DeckColumn[] = [];
  const x0 = Math.floor(Math.min(a.cx, b.cx)) - 3;
  const x1 = Math.ceil(Math.max(a.cx, b.cx)) + 3;
  const z0 = Math.floor(Math.min(a.cz, b.cz)) - 3;
  const z1 = Math.ceil(Math.max(a.cz, b.cz)) + 3;
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const along = (x - a.cx) * ux + (z - a.cz) * uz;
      const across = Math.abs(-(x - a.cx) * uz + (z - a.cz) * ux);
      if (across > 1.6 || along < br.sExit - 2 || along > br.sEnter + 2) continue;
      if (x < MARGIN || z < MARGIN || x > SKY_WORLD.x - 1 - MARGIN || z > SKY_WORLD.z - 1 - MARGIN) return null;
      let inside = false;
      for (let k = 0; k < isles.length; k++) {
        const u = reach(isles[k], x, z);
        if (k === br.a || k === br.b) { if (u <= 1) inside = true; } else if (u <= 1.2) return null;
      }
      if (inside) continue;
      if (inStairCorridor(x, z, 2)) return null;
      const t = along <= br.sExit ? 0 : along >= br.sEnter ? 1 : (along - br.sExit) / br.len;
      out.push({ x, z, y: a.top + Math.round((b.top - a.top) * t) });
    }
  }
  return out;
}

function plan(seed: number, attempt: number): Plan | null {
  const rng = mulberry32(((seed ^ 0x5c1a7e5) + Math.imul(attempt + 1, 0x9e3779b9)) >>> 0);
  const ri = (lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));
  const makeNoise = (n: number) => valueNoise2D((seed + Math.imul(n + 1, 7919)) >>> 0);
  const main: Isle = {
    id: 'main', cx: MAIN.cx, cz: MAIN.cz, r: MAIN.radius, top: MAIN.top, noise: makeNoise(0),
    // Two gentle hills, off to the sides of the flat arrival area.
    bumps: [{ x: MAIN.cx - 10, z: MAIN.cz - 6, r: 4 }, { x: MAIN.cx + 10, z: MAIN.cz - 5, r: 3 }],
  };
  const isles: Isle[] = [main];
  const bridges: Bridge[] = [];
  const claimed = new Map<number, number>();
  const claim = (deck: DeckColumn[]): boolean => {
    for (const c of deck) {
      const y = claimed.get(c.x + SKY_WORLD.x * c.z);
      if (y !== undefined && y !== c.y) return false;
    }
    for (const c of deck) claimed.set(c.x + SKY_WORLD.x * c.z, c.y);
    return true;
  };
  const want = 6 + Math.floor(rng() * 3);
  for (let n = 1; n <= want; n++) {
    let placed = false;
    for (let tries = 0; tries < 120 && !placed; tries++) {
      const parentIx = Math.floor(rng() * isles.length);
      const parent = isles[parentIx];
      const r = ri(7, 11);
      const dir = DIRS[Math.floor(rng() * 16)];
      const dist = parent.r + r + ri(6, 12);
      const cx = Math.round(parent.cx + dir[0] * dist);
      const cz = Math.round(parent.cz + dir[1] * dist);
      if (cx - r - 2 < MARGIN || cz - r - 2 < MARGIN || cx + r + 2 > SKY_WORLD.x - 1 - MARGIN || cz + r + 2 > SKY_WORLD.z - 1 - MARGIN) continue;
      if (isles.some(o => Math.hypot(o.cx - cx, o.cz - cz) < o.r + r + 6)) continue;
      const bumps: Bump[] = [];
      if (rng() < 0.65) bumps.push({ x: cx, z: cz, r: Math.round(r * 0.55) });
      if (rng() < 0.4) bumps.push({ x: cx + ri(-3, 3) + (rng() < 0.5 ? r - 3 : 3 - r), z: cz + ri(-2, 2), r: 2 });
      const isle: Isle = { id: `isle${n}`, cx, cz, r, top: MIN_TOP, noise: makeNoise(n), bumps };
      // Clear of the steps' corridor, over the whole disc.
      let blocked = false;
      for (let z = cz - r - 2; z <= cz + r + 2 && !blocked; z++) {
        for (let x = cx - r - 2; x <= cx + r + 2; x++) if (reach(isle, x, z) <= 1.2 && inStairCorridor(x, z, 3)) { blocked = true; break; }
      }
      if (blocked) continue;
      const gap = gapBetween(parent, isle);
      if (!gap || gap.len < 5 || gap.len > 16) continue;
      isle.top = Math.max(MIN_TOP, Math.min(MAX_TOP, parent.top + ri(-4, 5)));
      const most = Math.floor(gap.len / 2);
      isle.top = Math.max(parent.top - most, Math.min(parent.top + most, isle.top));
      isle.top = Math.max(MIN_TOP, Math.min(MAX_TOP, isle.top));
      if (Math.abs(isle.top - parent.top) > most) continue;
      isles.push(isle);
      const br: Bridge = { a: parentIx, b: isles.length - 1, ...gap };
      const deck = deckOf(isles, br);
      if (!deck || !claim(deck)) { isles.pop(); continue; }
      bridges.push(br);
      placed = true;
    }
    if (!placed) break;
  }
  if (isles.length < 7) return null;
  // Loops: a second bridge where two islands are close and their heights allow it.
  for (let i = 1; i < isles.length; i++) {
    for (let j = i + 1; j < isles.length; j++) {
      if (bridges.some(b => (b.a === i && b.b === j) || (b.a === j && b.b === i))) continue;
      const gap = gapBetween(isles[i], isles[j]);
      if (!gap || gap.len < 5 || gap.len > 12 || Math.abs(isles[i].top - isles[j].top) > Math.floor(gap.len / 2)) continue;
      if (rng() > 0.6) continue;
      const br: Bridge = { a: i, b: j, ...gap };
      const deck = deckOf(isles, br);
      if (deck && claim(deck)) bridges.push(br);
    }
  }
  return { isles, bridges };
}

function emptyVillage(): VillageLayout {
  const none = { x0: 0, z0: 0, x1: 0, z1: 0 };
  return {
    houses: [], route: [], routeCells: new Set<number>(), gate: [0, 0, 0], square: none, farmPlot: none,
    farm: { beds: [], pool: none, irrigation: none, pasture: none, gate: [], fence: [], herdSpawns: [], path: none },
    quarry: none, pad: none, stampedRects: [],
  };
}

/** The sky land for a seed: world, arrival spot and layout. Empty edits; the same seed always gives the same land. */
export function generateSky(seed: number): GeneratedWorld & { sky: SkyLayout } {
  let chosen: Plan | null = null;
  for (let attempt = 0; attempt < 60 && !chosen; attempt++) chosen = plan(seed, attempt);
  if (!chosen) throw new Error(`the sky land could not be planned for seed ${seed}`);
  const { isles, bridges } = chosen;
  const rng = mulberry32(((seed ^ 0x7ee5dec0) >>> 0));
  const world = new World(SKY_WORLD.x, SKY_WORLD.y, SKY_WORLD.z);
  world.beginBulk();
  const sx = world.sizeX;
  const sz = world.sizeZ;
  const col = (x: number, z: number): number => x + sx * z;

  // The floor under everything: unbreakable, never a gap.
  world.fillLayer(0, BlockId.CloudFloor);
  world.fillLayer(1, BlockId.CloudFloor);

  // Where the surface is, per column (-1 for none), and what decorations may not touch.
  const top = new Int16Array(sx * sz).fill(-1);
  const keepOff = new Uint8Array(sx * sz);
  const mark = (x: number, z: number, m: number): void => {
    for (let dz = -m; dz <= m; dz++) for (let dx = -m; dx <= m; dx++) {
      if (x + dx >= 0 && x + dx < sx && z + dz >= 0 && z + dz < sz) keepOff[col(x + dx, z + dz)] = 1;
    }
  };

  // The islands: grass on top, two of dirt, then stone tapering away underneath.
  const islandAt = new Int8Array(sx * sz).fill(-1);
  isles.forEach((isle, k) => {
    const depthMax = Math.max(3, Math.min(Math.round(isle.r * 0.7 + 3), isle.top - 4));
    for (let z = isle.cz - isle.r - 2; z <= isle.cz + isle.r + 2; z++) {
      for (let x = isle.cx - isle.r - 2; x <= isle.cx + isle.r + 2; x++) {
        const u = reach(isle, x, z);
        if (u > 1) continue;
        const y = isle.top + rise(isle, x, z);
        const depth = Math.max(1, Math.round(depthMax * (1 - u * u)));
        world.set(x, y, z, BlockId.Grass);
        for (let d = 1; d <= depth + (y - isle.top); d++) world.set(x, y - d, z, d <= 2 ? BlockId.Dirt : BlockId.Stone);
        top[col(x, z)] = y;
        islandAt[col(x, z)] = k;
      }
    }
  });

  // The bridges: two layers of cloud, ramping by at most one block every two.
  const deckCells: Cell3[][] = bridges.map(() => []);
  bridges.forEach((br, k) => {
    for (const c of deckOf(isles, br) ?? []) {
      if (top[col(c.x, c.z)] >= 0) continue;
      world.set(c.x, c.y, c.z, BlockId.Cloud);
      world.set(c.x, c.y - 1, c.z, BlockId.Cloud);
      top[col(c.x, c.z)] = c.y;
      deckCells[k].push([c.x, c.y + 1, c.z]);
      mark(c.x, c.z, 2);
    }
  });

  // The cloud steps: four wide, two long and one high, from the floor up to the main island's rim.
  const stairX0 = MAIN.cx - STAIR_HALF.lo;
  const stairX1 = MAIN.cx + STAIR_HALF.hi;
  let zTop = MAIN.cz;
  for (let x = stairX0; x <= stairX1; x++) {
    for (let z = MAIN.cz; z < sz; z++) if (islandAt[col(x, z)] === 0) zTop = Math.max(zTop, z);
  }
  zTop += 1;
  for (let x = stairX0; x <= stairX1; x++) {
    // A landing from each column's own rim to the first step, level with the island.
    for (let z = MAIN.cz; z <= zTop; z++) {
      if (top[col(x, z)] >= 0) continue;
      world.set(x, MAIN.top, z, BlockId.Cloud);
      world.set(x, MAIN.top - 1, z, BlockId.Cloud);
      top[col(x, z)] = MAIN.top;
    }
  }
  const stepCount = MAIN.top - SKY_FLOOR_TOP;
  for (let k = 1; k <= stepCount; k++) {
    const topY = SKY_FLOOR_TOP + k;
    const zA = zTop + 1 + 2 * (stepCount - k);
    for (let z = zA; z <= zA + 1; z++) {
      for (let x = stairX0; x <= stairX1; x++) {
        for (let y = SKY_GROUND_FEET; y <= topY; y++) world.set(x, y, z, BlockId.Cloud);
        top[col(x, z)] = topY;
      }
    }
  }
  for (let z = MAIN.cz; z <= zTop + 2 * stepCount + 2; z++) mark(MAIN.cx, z, 4);
  const stairs = {
    bottom: [MAIN.cx, SKY_GROUND_FEET, zTop + 2 * stepCount + 2] as Cell3,
    top: [MAIN.cx, MAIN.top + 1, zTop] as Cell3,
    width: stairX1 - stairX0 + 1,
  };

  // The arrival area: flat, clear, never decorated.
  const clear = { x0: MAIN.cx - 6, z0: MAIN.cz - 4, x1: MAIN.cx + 6, z1: MAIN.cz + 9, y0: MAIN.top + 1, y1: MAIN.top + 9 };
  for (let z = clear.z0 - 2; z <= clear.z1 + 2; z++) for (let x = clear.x0 - 2; x <= clear.x1 + 2; x++) mark(x, z, 0);

  // Trees on flat grass, and little flower blocks.
  const trees: Array<{ x: number; z: number }> = [];
  const flat = (x: number, z: number, m: number): boolean => {
    const y = top[col(x, z)];
    if (y < 0) return false;
    for (let dz = -m; dz <= m; dz++) for (let dx = -m; dx <= m; dx++) {
      if (top[col(x + dx, z + dz)] !== y || keepOff[col(x + dx, z + dz)]) return false;
    }
    return world.get(x, y, z) === BlockId.Grass;
  };
  const FLOWERS = [BlockId.WoolRed, BlockId.WoolYellow, BlockId.WoolBlue, BlockId.WoolWhite];
  const spawns: Cell3[] = [];
  const centres: Cell3[] = [];
  isles.forEach((isle, k) => {
    const pick = (): [number, number] => {
      // Whole-number draws only (no sin or cos), so every engine picks the same spots.
      for (;;) {
        const x = isle.cx + Math.floor(rng() * (2 * isle.r + 1)) - isle.r;
        const z = isle.cz + Math.floor(rng() * (2 * isle.r + 1)) - isle.r;
        if ((x - isle.cx) ** 2 + (z - isle.cz) ** 2 <= (isle.r * 0.85) ** 2) return [x, z];
      }
    };
    const nearCentre = (x: number, z: number): boolean => Math.abs(x - isle.cx) <= 2 && Math.abs(z - isle.cz) <= 2;
    const treeGoal = k === 0 ? 5 : Math.max(1, Math.round(isle.r / 4));
    for (let tries = 0, made = 0; tries < 80 && made < treeGoal; tries++) {
      const [x, z] = pick();
      if (islandAt[col(x, z)] !== k || nearCentre(x, z) || !flat(x, z, 2)) continue;
      if (trees.some(t => Math.max(Math.abs(t.x - x), Math.abs(t.z - z)) < 5)) continue;
      const y = top[col(x, z)];
      if (y + 6 >= SKY_WORLD.y) continue;
      for (let h = 1; h <= 4; h++) world.set(x, y + h, z, BlockId.Wood);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (let h = 5; h <= 6; h++) world.set(x + dx, y + h, z + dz, BlockId.Leaves);
      mark(x, z, 2);
      trees.push({ x, z });
      made++;
    }
    const flowerGoal = k === 0 ? 8 : Math.max(2, Math.round(isle.r / 2.5));
    for (let tries = 0, made = 0; tries < 80 && made < flowerGoal; tries++) {
      const [x, z] = pick();
      if (islandAt[col(x, z)] !== k || nearCentre(x, z) || !flat(x, z, 1)) continue;
      if (trees.some(t => Math.max(Math.abs(t.x - x), Math.abs(t.z - z)) < 3)) continue;
      world.set(x, top[col(x, z)] + 1, z, FLOWERS[Math.floor(rng() * FLOWERS.length)]);
      mark(x, z, 1);
      made++;
    }
    // The middle of the island: a standable cell for the walk to aim at.
    centres.push([isle.cx, top[col(isle.cx, isle.cz)] + 1, isle.cz]);
    // Where the friendly dinosaurs live: flat, clear, away from each other.
    const mine: Cell3[] = [];
    const wanted = 2;
    for (let tries = 0; tries < 200 && mine.length < wanted; tries++) {
      const [x, z] = pick();
      if (islandAt[col(x, z)] !== k || !flat(x, z, 1) || nearCentre(x, z)) continue;
      if (k === 0 && x >= clear.x0 - 3 && x <= clear.x1 + 3 && z >= clear.z0 - 3 && z <= clear.z1 + 3) continue;
      if (mine.some(m => Math.max(Math.abs(m[0] - x), Math.abs(m[2] - z)) < 4)) continue;
      mine.push([x, top[col(x, z)] + 1, z]);
      mark(x, z, 1);
    }
    if (mine.length === 0) mine.push([isle.cx, top[col(isle.cx, isle.cz)] + 1, isle.cz]);
    spawns.push(...mine);
  });

  // Diamonds, in the rock: one outcrop in plain sight on every island, and buried clusters a little way
  // down that he digs for. Never near the arrival spot, a bridge, the steps or a decoration.
  const diamond = new Set<number>();
  const placeCluster = (isle: Isle, k: number, surface: boolean): boolean => {
    for (let tries = 0; tries < 500; tries++) {
      const a = isle.cx + Math.floor(rng() * (2 * isle.r + 1)) - isle.r;
      const b = isle.cz + Math.floor(rng() * (2 * isle.r + 1)) - isle.r;
      const u = reach(isle, a, b);
      if (islandAt[col(a, b)] !== k || u < 0.3 || u > 0.8 || keepOff[col(a, b)]) continue;
      if (k === 0 && a >= clear.x0 - 4 && a <= clear.x1 + 4 && b >= clear.z0 - 4 && b <= clear.z1 + 4) continue;
      const y0 = top[col(a, b)] - (surface ? 0 : 3 + Math.floor(rng() * 2));
      const want = 2 + Math.floor(rng() * 4);
      if (surface ? !flat(a, b, 0) : world.get(a, y0, b) !== BlockId.Stone || world.get(a, y0 + 1, b) !== BlockId.Stone) continue;
      let near = false;
      for (let dz = -3; dz <= 3 && !near; dz++) for (let dx = -3; dx <= 3; dx++) if (diamond.has(col(a + dx, b + dz))) { near = true; break; }
      if (near) continue;
      const cells: Array<[number, number, number]> = [[a, y0, b]];
      for (let guard = 0; guard < 60 && cells.length < want; guard++) {
        const [px, py, pz] = cells[Math.floor(rng() * cells.length)];
        const step = Math.floor(rng() * (surface ? 4 : 6));
        const [dx, dy, dz] = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]][step];
        const n: [number, number, number] = [px + dx, py + dy, pz + dz];
        if (cells.some(c => c[0] === n[0] && c[1] === n[1] && c[2] === n[2])) continue;
        if (islandAt[col(n[0], n[2])] !== k || keepOff[col(n[0], n[2])]) continue;
        if (k === 0 && n[0] >= clear.x0 - 4 && n[0] <= clear.x1 + 4 && n[2] >= clear.z0 - 4 && n[2] <= clear.z1 + 4) continue;
        if (surface ? (top[col(n[0], n[2])] !== y0 || world.get(n[0], n[1], n[2]) !== BlockId.Grass)
          : (world.get(n[0], n[1], n[2]) !== BlockId.Stone || n[1] < top[col(n[0], n[2])] - 4 || n[1] > top[col(n[0], n[2])] - 3)) continue;
        cells.push(n);
      }
      if (cells.length < 2) continue;
      for (const [x, y, z] of cells) {
        world.set(x, y, z, BlockId.Diamond);
        diamond.add(col(x, z));
        mark(x, z, 1);
        // A little rocky patch round an outcrop.
        if (surface) {
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (top[col(x + dx, z + dz)] === y && world.get(x + dx, y, z + dz) === BlockId.Grass && !keepOff[col(x + dx, z + dz)]) world.set(x + dx, y, z + dz, BlockId.Stone);
          }
        }
      }
      return true;
    }
    return false;
  };
  isles.forEach((isle, k) => {
    placeCluster(isle, k, true);
    for (let n = 0; n < 4; n++) placeCluster(isle, k, false);
  });

  const arch: Cell3 = [MAIN.cx, MAIN.top + 1, MAIN.cz - 1];
  const islands = isles.map((isle, k) => ({ id: isle.id, centre: centres[k], radius: isle.r }));
  const town = stampSkyTown(world, top, islandAt, islands, arch);
  const fossil = stampFossilIsle(world, town);
  world.endBulk();
  const spawnCell: Cell3 = [MAIN.cx, MAIN.top + 1, MAIN.cz + 6];
  const sky: SkyLayout = {
    arch,
    islands,
    dinoSpawns: spawns,
    bridges: bridges.map((br, k) => ({ from: isles[br.a].id, to: isles[br.b].id, cells: deckCells[k] })),
    stairs,
    clear,
    town,
    fossil,
  };
  const none = { x0: 0, z0: 0, x1: 0, z1: 0 };
  return {
    world,
    spawn: { x: spawnCell[0], y: spawnCell[1], z: spawnCell[2] },
    village: emptyVillage(),
    outer: { hills: [], ponds: [], trees },
    tower: emptyTower().info,
    towerRoute: [],
    towerRects: [],
    towerPad: none,
    caves: EMPTY_CAVES,
    sky,
  };
}
