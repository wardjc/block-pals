import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BlockId } from '../core/blocks';
import type { Rect } from '../core/houses';
import { isStandable, pathTowards, type Cell } from '../core/pathfind';
import type { TowerInfo } from '../core/tower';
import type { World } from '../core/world';
import type { EntityBox } from '../input/entityPick';

/**
 * The star arch between his world and the sky islands: drawn, never blocks (like the Christmas tree), so it
 * changes nothing he built, is not in the saved game, and can be walked through. If he builds or digs
 * where it stands it moves aside.
 */

/** Cells kept free each way from the middle (5 wide, 3 deep), and the open height it needs. */
export const ARCH_REACH_X = 2;
export const ARCH_REACH_Z = 1;
export const ARCH_ROOM = 7;

/** Flat ground with nothing but open air above it, over the whole footprint. */
export function archFits(world: World, [x, y, z]: Cell): boolean {
  for (let dx = -ARCH_REACH_X; dx <= ARCH_REACH_X; dx++) {
    for (let dz = -ARCH_REACH_Z; dz <= ARCH_REACH_Z; dz++) {
      if (!isStandable(world, [x + dx, y, z + dz])) return false;
      const under = world.get(x + dx, y - 1, z + dz);
      if (under === BlockId.Leaves || under === BlockId.AppleLeaves || under === BlockId.RoofTile || under === BlockId.Farmland) return false;
      for (let h = 0; h < ARCH_ROOM; h++) if (world.get(x + dx, y + h, z + dz) !== BlockId.Air) return false;
    }
  }
  return true;
}

export interface ArchPlace {
  /** Where it would like to stand (a feet cell). */
  want: Cell;
  /** Columns the arch must keep out of (the tower, its doorway and its path). */
  avoid: readonly Rect[];
  /** How far it may move aside, and how much higher or lower than `want` the ground may be. */
  radius: number;
  rise: number;
  /** Anything more the spot must be. */
  also?: (spot: Cell) => boolean;
}

/** The free spot nearest the one it wants, or null when he has built all over the place. */
export function archSpot(world: World, p: ArchPlace): Cell | null {
  const [wx, wy, wz] = p.want;
  const spots: Array<{ x: number; z: number; d: number }> = [];
  for (let dx = -p.radius; dx <= p.radius; dx++) for (let dz = -p.radius; dz <= p.radius; dz++) spots.push({ x: wx + dx, z: wz + dz, d: Math.hypot(dx, dz) });
  spots.sort((a, b) => a.d - b.d);
  for (const { x, z } of spots) {
    if (p.avoid.some(r => x + ARCH_REACH_X >= r.x0 && x - ARCH_REACH_X <= r.x1 && z + ARCH_REACH_Z >= r.z0 && z - ARCH_REACH_Z <= r.z1)) continue;
    const y = world.topSolidY(x, z) + 1;
    if (y < 1 || Math.abs(y - wy) > p.rise) continue;
    if (archFits(world, [x, y, z]) && (p.also?.([x, y, z]) ?? true)) return [x, y, z];
  }
  return null;
}

/** At home: on the hilltop beside the tower, in front of its corner, clear of the door and the path up to it. */
export function homeArchPlace(tower: Pick<TowerInfo, 'rect' | 'doorFront' | 'doorCells' | 'groundY'>, pad: Rect, route: readonly Cell[]): ArchPlace {
  const doorX = tower.doorCells.map(c => c[0]);
  const door: Rect = { x0: Math.min(...doorX) - 1, x1: Math.max(...doorX) + 1, z0: tower.doorFront[2] - 6, z1: tower.rect.z0 };
  const path = route.map(([x, , z]) => ({ x0: x - 1, x1: x + 1, z0: z - 1, z1: z + 1 }));
  return {
    want: [pad.x1 - ARCH_REACH_X, tower.groundY + 1, tower.doorFront[2] - 1],
    avoid: [tower.rect, door, ...path], radius: 20, rise: 4,
  };
}

/** Not down in a pit or a trench he dug, nor alone on a pillar: he can walk about from here. */
const OPEN_CELLS = 120;
export function archOpenGround(world: World, [x, y, z]: Cell): boolean {
  return (pathTowards(world, [x, y, z], [x, y + 1000, z], () => true, OPEN_CELLS)?.visited ?? 0) >= OPEN_CELLS;
}

/** In the sky: open ground in the arrival area; and if he has dug or built all over that, anywhere at all, so there is always a way home. */
export function skyArchSpot(world: World, want: Cell): Cell {
  const also = (c: Cell): boolean => archOpenGround(world, c);
  const near = { want, avoid: [], radius: 12, rise: 3 }, anywhere = { want, avoid: [], radius: world.sizeX, rise: world.sizeY };
  return archSpot(world, { ...near, also }) ?? archSpot(world, { ...anywhere, also }) ?? archSpot(world, anywhere) ?? want;
}

/** The cell to walk to: just in front of the arch on the side nearest him, or in it when both sides are blocked. */
export function archFront(world: World, [x, y, z]: Cell, from: { x: number; z: number }): Cell {
  const cells: Cell[] = [[x, y, z - 1], [x, y, z + 1], [x, y, z]];
  const near = (c: Cell): number => Math.hypot(c[0] + 0.5 - from.x, c[2] + 0.5 - from.z) + (c[2] === z ? 100 : 0);
  return cells.filter(c => isStandable(world, c)).sort((a, b) => near(a) - near(b))[0] ?? [x, y, z];
}

// ---- the picture ----

type P2 = readonly [number, number];
/** The arc's middle, and its inner and outer edge. */
const ARC_Y = 3.4;
const R_IN = 1.55;
const R_OUT = 2.45;
const R_MID = (R_IN + R_OUT) / 2;
const DEPTH = 0.45;
const IVORY = 0xfff7e4, CREAM = 0xf6e3b8, GOLD = 0xf0bd45, RIM = 0xe2a336;

/** The won colour of each star, in STAR_BLOCKS order (honey, mint, berry, sky, lilac, peach, meadow, pearl). */
export const STAR_COLOURS: readonly number[] = [0xffc021, 0x1fcfb4, 0xff5fa8, 0x3f93ff, 0xa976ff, 0xff8450, 0x6fd23a, 0xfff2fb];
/** A star not won yet: pale grey-blue. */
export const UNLIT_STAR = 0xa9b8cc;

/** Middles of the eight stars, up the left side, over the top and down the right. */
export const STAR_SPOTS: readonly P2[] = [
  [-R_MID, 1.25], [-R_MID, 2.7],
  ...[156, 112, 68, 24].map(deg => [Math.cos((deg * Math.PI) / 180) * R_MID, ARC_Y + Math.sin((deg * Math.PI) / 180) * R_MID] as const),
  [R_MID, 2.7], [R_MID, 1.25],
];

/** A flat-shaded solid: a convex-from-its-middle outline pushed out to +-depth, its two faces raised to a point by `peak`. */
function solid(outline: readonly P2[], depth: number, colour: number, peak = 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const mx = outline.reduce((s, p) => s + p[0], 0) / outline.length, my = outline.reduce((s, p) => s + p[1], 0) / outline.length;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    pos.push(mx, my, depth + peak, a[0], a[1], depth, b[0], b[1], depth);
    pos.push(mx, my, -depth - peak, b[0], b[1], -depth, a[0], a[1], -depth);
    pos.push(a[0], a[1], depth, a[0], a[1], -depth, b[0], b[1], -depth);
    pos.push(a[0], a[1], depth, b[0], b[1], -depth, b[0], b[1], depth);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const c = new THREE.Color(colour);
  const colours = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) c.toArray(colours, i);
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return g;
}

/** Anticlockwise outlines. */
const box = (x0: number, y0: number, x1: number, y1: number): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const wedge = (a0: number, a1: number, r0: number, r1: number): P2[] => {
  const at = (r: number, a: number): P2 => [Math.cos(a) * r, ARC_Y + Math.sin(a) * r];
  return [at(r0, a0), at(r1, a0), at(r1, a1), at(r0, a1)];
};
const star = ([x, y]: P2, r: number): P2[] => Array.from({ length: 10 }, (_, i) => {
  const a = Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? r * 0.54 : r;
  return [x + Math.cos(a) * k, y + Math.sin(a) * k] as const;
});

function stoneGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const col = (half: number, y0: number, y1: number): P2[] => box(side * R_MID - half, y0, side * R_MID + half, y1);
    parts.push(solid(col(0.52, 0, 0.36), DEPTH + 0.12, GOLD));
    [[0.36, 1.12, IVORY], [1.12, 1.9, CREAM], [1.9, 2.6, IVORY], [2.6, 3.2, CREAM]].forEach(([y0, y1, c]) => parts.push(solid(col(0.45, y0, y1), DEPTH, c)));
    parts.push(solid(col(0.52, 3.2, ARC_Y), DEPTH + 0.08, GOLD));
  }
  const N = 9;
  for (let i = 0; i < N; i++) {
    const key = i === (N - 1) / 2;
    parts.push(solid(wedge((i / N) * Math.PI, ((i + 1) / N) * Math.PI, key ? R_IN - 0.1 : R_IN, key ? R_OUT + 0.12 : R_OUT), key ? DEPTH + 0.1 : DEPTH, key ? GOLD : i % 2 ? CREAM : IVORY));
  }
  for (const at of STAR_SPOTS) parts.push(solid(star(at, 0.7), DEPTH + 0.13, RIM));
  return mergeGeometries(parts);
}

const STAR_VERTS = 10 * 12;
const starGeometry = (): THREE.BufferGeometry => mergeGeometries(STAR_SPOTS.map(at => solid(star(at, 0.58), DEPTH + 0.16, UNLIT_STAR, 0.14)));

/** The opening's outline: straight sides and a round top. */
function openingGeometry(): THREE.BufferGeometry {
  const rim: P2[] = [[R_IN, 0.02]];
  for (let i = 0; i <= 14; i++) rim.push([Math.cos((i / 14) * Math.PI) * R_IN, ARC_Y + Math.sin((i / 14) * Math.PI) * R_IN]);
  rim.push([-R_IN, 0.02]);
  const pos: number[] = [], col: number[] = [];
  const middle = new THREE.Color(0xfffef4), edge = new THREE.Color(0xffd978);
  rim.forEach((a, i) => {
    const b = rim[(i + 1) % rim.length];
    pos.push(0, 2.3, 0, a[0], a[1], 0, b[0], b[1], 0);
    col.push(...middle.toArray(), ...edge.toArray(), ...edge.toArray());
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

type Vec3 = { x: number; y: number; z: number };
const HALF_W = 2.7, HALF_D = 0.7, TOP = 6.1;

/** What the camera needs: the whole arch, a see-through one (he is behind it), or none (the camera is in it). */
export function archView(camera: Vec3, player: Vec3, foot: Vec3): 'solid' | 'clear' | 'hidden' {
  const inside = (x: number, y: number, z: number, air: number): boolean =>
    Math.abs(x - foot.x) < HALF_W + air && Math.abs(z - foot.z) < HALF_D + air && y > foot.y - air && y < foot.y + TOP + air;
  if (inside(camera.x, camera.y, camera.z, 0.3)) return 'hidden';
  const STEPS = 24;
  // Up to a little short of him, so standing just in front of it or in its doorway does not fade it.
  for (let i = 1; i < STEPS - 3; i++) {
    const t = i / STEPS;
    if (inside(camera.x + (player.x - camera.x) * t, camera.y + (player.y + 1 - camera.y) * t, camera.z + (player.z - camera.z) * t, 0)) return 'clear';
  }
  return 'solid';
}

const SPARKS = 18;
/** The shimmer breathes this slowly: a soft glow, never a flash. */
const BREATH_SECONDS = 4;

/** Four meshes at most: the stone, the eight stars, and once every star is lit the shimmer and its drifting sparks. */
export class SkyArch {
  readonly group = new THREE.Group();
  private readonly stars: THREE.Mesh;
  private readonly shimmer: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly sparks: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly stone: THREE.Material[] = [];
  private view: 'solid' | 'clear' | 'hidden' = 'solid';
  private placed = false;
  private isOpen = false;

  constructor(scene: THREE.Scene) {
    const add = (g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, m);
      this.group.add(mesh);
      this.stone.push(m);
      return mesh;
    };
    add(stoneGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x3a3120 }));
    this.stars = add(starGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.shimmer = new THREE.Mesh(openingGeometry(), new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false,
    }));
    this.shimmer.renderOrder = 2;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.sparks = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.13, transparent: true, opacity: 0.95, depthWrite: false }));
    this.sparks.frustumCulled = false; // its points move, its bounds do not
    this.sparks.renderOrder = 3;
    this.group.add(this.shimmer, this.sparks);
    this.group.visible = false;
    this.setStars([]);
    scene.add(this.group);
  }

  /** Colours the stars he has won; `open` (all eight unless told otherwise) fills it with the shimmer. */
  setStars(won: readonly boolean[], open = STAR_SPOTS.every((_, i) => won[i] === true)): void {
    const attr = this.stars.geometry.getAttribute('color') as THREE.BufferAttribute;
    const c = new THREE.Color();
    STAR_SPOTS.forEach((_, s) => {
      for (let v = 0; v < STAR_VERTS; v++) {
        // Each point of the star has a light and a soft side, and its edge is the deepest.
        const facet = Math.floor(v / 12), part = Math.floor((v % 12) / 3);
        c.setHex(won[s] ? STAR_COLOURS[s] : UNLIT_STAR);
        if (part >= 2) c.multiplyScalar(0.78);
        else if ((facet + part) % 2) c.multiplyScalar(0.84);
        else if (won[s]) c.lerp(new THREE.Color(0xffffff), 0.18);
        c.toArray(attr.array, (s * STAR_VERTS + v) * 3);
      }
    });
    attr.needsUpdate = true;
    this.isOpen = open;
    this.shimmer.visible = this.sparks.visible = open;
  }

  get open(): boolean {
    return this.isOpen;
  }

  /** Stands the arch on a cell, or puts it away. */
  place(cell: Cell | null): void {
    this.placed = cell !== null;
    this.group.visible = this.placed && this.view !== 'hidden';
    if (cell) this.group.position.set(cell[0] + 0.5, cell[1], cell[2] + 0.5);
  }

  update(seconds: number, camera?: Vec3, player?: Vec3): void {
    if (!this.placed) return;
    if (camera && player) this.look(archView(camera, player, this.group.position));
    if (!this.isOpen) return;
    const breath = Math.sin((seconds / BREATH_SECONDS) * Math.PI * 2);
    this.shimmer.material.opacity = (0.66 + 0.1 * breath) * (this.view === 'clear' ? 0.25 : 1);
    const at = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < SPARKS; i++) {
      const p = (seconds * (0.1 + (i % 5) * 0.018) + i * 0.618) % 1;
      const y = 0.2 + p * 4.4;
      const half = y <= ARC_Y ? R_IN : Math.sqrt(Math.max(0, R_IN * R_IN - (y - ARC_Y) ** 2));
      at.setXYZ(i, Math.sin(i * 2.4 + seconds * 0.35) * (half - 0.15), y, i % 2 ? 0.12 : -0.12);
    }
    at.needsUpdate = true;
  }

  private look(view: 'solid' | 'clear' | 'hidden'): void {
    if (view === this.view) return;
    this.view = view;
    this.group.visible = this.placed && view !== 'hidden';
    for (const m of this.stone) {
      m.transparent = view === 'clear';
      m.opacity = view === 'clear' ? 0.22 : 1;
      m.depthWrite = view !== 'clear';
      m.needsUpdate = true;
    }
  }

  /**
   * Its own shape for the tap ray (nothing round it): the two sides, the top, and the doorway only while the
   * shimmer fills it, so he can dig, build and walk through an unlit arch as if it were not there.
   */
  boxes(): EntityBox[] {
    if (!this.group.visible) return [];
    const { x, y, z } = this.group.position;
    const part = (x0: number, y0: number, x1: number, y1: number, d: number): EntityBox => ({
      type: 'arch', id: 0, padScale: 0, min: [x + x0, y + y0, z - d], max: [x + x1, y + y1, z + d],
    });
    const out = [
      part(-2.6, 0, -R_IN, ARC_Y, 0.6), part(R_IN, 0, 2.6, ARC_Y, 0.6),
      part(-2.6, ARC_Y, -1.2, 5.3, 0.6), part(1.2, ARC_Y, 2.6, 5.3, 0.6), part(-1.5, R_IN + ARC_Y - 0.1, 1.5, 6, 0.6),
    ];
    if (this.isOpen) out.push(part(-R_IN, 0, R_IN, ARC_Y + R_IN, 0.15));
    return out;
  }

  /** Draw calls and triangles, for the budget check. */
  stats(): { meshes: number; triangles: number } {
    let triangles = 0;
    for (const o of this.group.children) if (o instanceof THREE.Mesh) triangles += (o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3;
    return { meshes: this.group.children.length, triangles };
  }
}
