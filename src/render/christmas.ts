import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isStandable, type Cell } from '../core/pathfind';
import type { Rect } from '../core/village';
import { BlockId } from '../core/blocks';
import type { World } from '../core/world';

/**
 * The village Christmas tree: a decoration, never blocks, so it cannot overwrite anything he built and
 * is not part of the saved game. It stands in the square from 1 December to 6 January (tablet clock).
 */

/** 1 December to 6 January, by the tablet's own date. */
export function isChristmasTime(now: Date): boolean {
  return now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 6);
}

/** Cells kept free each way from the trunk, and the height the tree needs. */
export const TREE_REACH = 2;
export const TREE_HEIGHT = 9;

/** Nothing but open air above flat ground, with room all round. */
export function treeFits(world: World, [x, y, z]: Cell): boolean {
  for (let dx = -TREE_REACH; dx <= TREE_REACH; dx++) {
    for (let dz = -TREE_REACH; dz <= TREE_REACH; dz++) {
      if (!isStandable(world, [x + dx, y, z + dz])) return false;
      for (let h = 0; h < TREE_HEIGHT; h++) if (world.get(x + dx, y + h, z + dz) !== BlockId.Air) return false;
    }
  }
  return true;
}

/** The free spot nearest the middle of the square, or null when he has built all over it. */
export function treeSpot(world: World, square: Rect, y: number): Cell | null {
  const cx = (square.x0 + square.x1) / 2, cz = (square.z0 + square.z1) / 2;
  let best: Cell | null = null;
  let bestD = Infinity;
  for (let x = square.x0 + TREE_REACH; x <= square.x1 - TREE_REACH; x++) {
    for (let z = square.z0 + TREE_REACH; z <= square.z1 - TREE_REACH; z++) {
      const d = Math.hypot(x - cx, z - cz);
      if (d < bestD && treeFits(world, [x, y, z])) { best = [x, y, z]; bestD = d; }
    }
  }
  return best;
}

type Vec3 = { x: number; y: number; z: number };

/** Half the width of the branches (with a little air) at a height above the ground; 0 above the star. */
const halfWidth = (h: number): number => (h < 0.6 || h > 8.6 ? 0 : 2.6 - (h / 8.6) * 2);

/** What the camera needs: the whole tree, a see-through one (he is behind it), or none (the camera is in it). */
export function treeView(camera: Vec3, player: Vec3, foot: Vec3): 'solid' | 'clear' | 'hidden' {
  const inside = (x: number, y: number, z: number, air: number): boolean => {
    const half = halfWidth(y - foot.y);
    return half > 0 && Math.abs(x - foot.x) < half + air && Math.abs(z - foot.z) < half + air;
  };
  if (inside(camera.x, camera.y, camera.z, 0.4)) return 'hidden';
  const STEPS = 16;
  for (let i = 1; i <= STEPS; i++) {
    const t = i / STEPS;
    if (inside(camera.x + (player.x - camera.x) * t, camera.y + (player.y + 1 - camera.y) * t, camera.z + (player.z - camera.z) * t, 0)) return 'clear';
  }
  return 'solid';
}

interface Box { w: number; h: number; d: number; x: number; y: number; z: number; colour: number }

/** Green tiers with snowy edges, a trunk and wrapped presents (all inside the free cells). */
export function treeBoxes(): Box[] {
  const boxes: Box[] = [{ w: 0.8, h: 1.2, d: 0.8, x: 0, y: 0.6, z: 0, colour: 0x8a5a33 }];
  const tiers = [4.2, 3.5, 2.8, 2.1, 1.4, 0.8];
  tiers.forEach((w, i) => {
    const y = 1.5 + i * 1.02;
    boxes.push({ w, h: 0.9, d: w, x: 0, y, z: 0, colour: i % 2 ? 0x3f9b57 : 0x358a4c });
    boxes.push({ w: w * 0.86, h: 0.14, d: w * 0.86, x: 0, y: y + 0.51, z: 0, colour: 0xf6fbff });
  });
  const present = (x: number, z: number, s: number, paper: number, ribbon: number): void => {
    boxes.push({ w: s, h: s, d: s, x, y: s / 2 + 0.01, z, colour: paper });
    boxes.push({ w: s + 0.04, h: s + 0.04, d: s * 0.2, x, y: s / 2 + 0.03, z, colour: ribbon });
    boxes.push({ w: s * 0.2, h: s + 0.06, d: s + 0.06, x, y: s / 2 + 0.04, z, colour: ribbon });
  };
  present(1.3, 1.5, 0.7, 0xe8505b, 0xffe08a);
  present(-1.4, 1.4, 0.8, 0x4f8fe6, 0xffffff);
  present(0.1, 1.8, 0.5, 0xffc53d, 0xe8505b);
  present(1.6, -1.1, 0.6, 0x9a6be0, 0xffe08a);
  present(-1.5, -1.3, 0.65, 0x46b98a, 0xffffff);
  return boxes;
}

const LIGHT_COLOURS = [0xff6b6b, 0xffd84d, 0x6bc7ff, 0xff9ce0];
/** The lights swap between bright and soft this slowly: a gentle twinkle, never a flash. */
const TWINKLE_SECONDS = 3;

function coloured(b: Box): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(b.w, b.h, b.d);
  g.translate(b.x, b.y, b.z);
  g.deleteAttribute('uv');
  const c = new THREE.Color(b.colour);
  const n = g.getAttribute('position').count;
  const colours = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colours, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return g;
}

function lightBoxes(odd: number): Box[] {
  const out: Box[] = [];
  const tiers = [4.2, 3.5, 2.8, 2.1, 1.4];
  tiers.forEach((w, i) => {
    const count = Math.max(2, 4 - Math.floor(i / 2));
    for (let side = 0; side < 4; side++) {
      for (let k = 0; k < count; k++) {
        if ((k + side + i) % 2 !== odd) continue;
        const along = ((k + 0.5) / count - 0.5) * w * 0.9, out_ = w / 2 + 0.03;
        const [x, z] = side === 0 ? [along, out_] : side === 1 ? [out_, along] : side === 2 ? [along, -out_] : [-out_, along];
        out.push({ w: 0.24, h: 0.24, d: 0.24, x, y: 1.38 + i * 1.02, z, colour: LIGHT_COLOURS[(k + side * 2 + i) % 4] });
      }
    }
  });
  return out;
}

/** Four meshes: the tree, two sets of lights that take turns to glow, and the star. */
export class ChristmasTree {
  readonly group = new THREE.Group();
  private readonly lights: THREE.MeshBasicMaterial[] = [];
  private readonly star: THREE.Mesh;
  private readonly materials: THREE.Material[] = [];
  private placed = false;
  private view: 'solid' | 'clear' | 'hidden' = 'solid';

  constructor(scene: THREE.Scene) {
    const mesh = (boxes: Box[], material: THREE.Material): THREE.Mesh => {
      const m = new THREE.Mesh(mergeGeometries(boxes.map(coloured)), material);
      this.group.add(m);
      this.materials.push(material);
      return m;
    };
    mesh(treeBoxes(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    for (const odd of [0, 1]) {
      const material = new THREE.MeshBasicMaterial({ vertexColors: true });
      this.lights.push(material);
      mesh(lightBoxes(odd), material);
    }
    const gold = 0xffe14d;
    this.star = mesh([
      { w: 0.4, h: 1.2, d: 0.3, x: 0, y: 0, z: 0, colour: gold },
      { w: 1.2, h: 0.4, d: 0.28, x: 0, y: 0.08, z: 0, colour: gold },
      { w: 0.72, h: 0.72, d: 0.26, x: 0, y: 0, z: 0, colour: 0xfff0a0 },
    ], new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.star.position.y = 7.9;
    this.group.visible = false;
    scene.add(this.group);
  }

  /** Stands the tree on a cell, or puts it away. */
  place(cell: Cell | null): void {
    this.placed = cell !== null;
    this.group.visible = this.placed && this.view !== 'hidden';
    if (cell) this.group.position.set(cell[0] + 0.5, cell[1], cell[2] + 0.5);
  }

  update(seconds: number, camera: Vec3, player: Vec3): void {
    if (!this.placed) return;
    const view = treeView(camera, player, this.group.position);
    if (view !== this.view) {
      this.view = view;
      this.group.visible = view !== 'hidden';
      for (const m of this.materials) {
        m.transparent = view === 'clear';
        m.opacity = view === 'clear' ? 0.14 : 1;
        m.depthWrite = view !== 'clear';
        m.needsUpdate = true;
      }
    }
    const s = Math.sin((seconds / TWINKLE_SECONDS) * Math.PI * 2);
    this.lights[0].color.setScalar(0.8 + 0.2 * s);
    this.lights[1].color.setScalar(0.8 - 0.2 * s);
    this.star.rotation.y = seconds * 0.5;
  }
}
