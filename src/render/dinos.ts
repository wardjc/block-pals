import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Baby dinosaurs for the sky islands. Like the people and the farm animals they are made of blocks,
// stand with their feet at y = 0 and face +z, but every block is soft-edged.
// Each moving part is one merged mesh with vertex colours; all of them share one material, and all
// dinosaurs of one kind and variant share their geometry.
//
//   dino (the game moves and turns this) > rig (hops) > legFL, legFR, legBL, legBR
//                                                     > body > tail
//                                                            > head > eyes (blinks)

export type DinoKind = 'longneck' | 'threehorn' | 'plateback';
export type DinoState = 'idle' | 'walk' | 'happy';

export const DINO_KINDS: readonly DinoKind[] = ['longneck', 'threehorn', 'plateback'];
export const DINO_VARIANTS = 3;
export const DINO_MAX_HEIGHT = 1.8;
/** Triangles a single dinosaur may cost: several are in view at once on a slow tablet. */
export const DINO_MAX_TRIANGLES = 2000;
export const DINO_LEGS = ['legFL', 'legFR', 'legBL', 'legBR'] as const;
/** The parts that are meshes: one draw call each. */
export const DINO_PARTS = ['body', 'head', 'eyes', 'tail', ...DINO_LEGS] as const;
type PartName = typeof DINO_PARTS[number];

type Vec = [number, number, number];
/**
 * A soft-edged block: size, colour, centre (whole-model coordinates), roundness (0 a box, 0.5 an egg),
 * turn about x and z.
 * `detail` is how many strips each face has (12 x detail² triangles at most, before the hidden ones are dropped).
 */
interface Blob { size: Vec; colour: number; at: Vec; round: number; rx: number; rz: number; detail: number }

interface Coat { skin: number; belly: number; spots: number; feet: number; trim: number; blush: number }
interface Plan {
  body: Blob[]; head: Blob[]; eyes: Blob[]; tail: Blob[];
  leg: { size: Vec; colour: number; foot: number };
  /** Hip positions: half the width between the legs, and how far forward and back they stand. */
  hips: { x: number; front: number; back: number };
  pivots: { body: Vec; head: Vec; eyes: Vec; tail: Vec };
}

const COCOA = 0x3b2436;
const WHITE = 0xffffff;
const CREAM = 0xfff3d6;
const SMILE = 0x7d3344;

const blob = (w: number, h: number, d: number, colour: number, x: number, y: number, z: number,
  round = 0.36, rx = 0, rz = 0, detail = Math.max(w, h, d) > 0.7 ? 4 : Math.max(w, h, d) > 0.42 ? 3 : 2): Blob =>
  ({ size: [w, h, d], colour, at: [x, y, z], round, rx, rz, detail });

const SIDES = [-1, 1] as const;

/** Big eyes that wrap round the front corners of the head, so they show from the front AND the side. */
function eyesFor(x: number, y: number, z: number): Blob[] {
  return SIDES.flatMap(s => [
    blob(0.16, 0.21, 0.12, COCOA, s * x, y, z, 0.4, 0, 0, 4),
    blob(0.066, 0.075, 0.03, WHITE, s * x - 0.022, y + 0.042, z + 0.055, 0.42),
    blob(0.032, 0.034, 0.03, WHITE, s * x + 0.016, y - 0.036, z + 0.051, 0.2, 0, 0, 1),
    blob(0.03, 0.065, 0.05, WHITE, s * (x + 0.072), y + 0.042, z + 0.005, 0.2, 0, 0, 1),
  ]);
}

/** Two dots of a nose, a smile that turns up at the ends, and rosy cheeks. `z` is the front of the muzzle. */
function muzzle(y: number, z: number, blush: number, cheekX: number, cheekZ: number): Blob[] {
  return [
    blob(0.15, 0.04, 0.03, SMILE, 0, y - 0.06, z, 0.2, 0, 0, 1),
    ...SIDES.flatMap(s => [
      blob(0.09, 0.04, 0.03, SMILE, s * 0.096, y - 0.037, z - 0.004, 0.2, 0, s * 0.75, 1),
      blob(0.028, 0.034, 0.02, SMILE, s * 0.05, y + 0.06, z - 0.004, 0.2, 0, 0, 1),
      blob(0.13, 0.1, 0.13, blush, s * cheekX, y + 0.02, cheekZ, 0.42),
    ]),
  ];
}

const COATS: Record<DinoKind, readonly [Coat, Coat, Coat]> = {
  longneck: [
    { skin: 0x63b8f5, belly: 0xe2f5ff, spots: 0x3f93e0, feet: 0x4aa0e8, trim: 0xffd35c, blush: 0xff93a8 },
    { skin: 0xb592f2, belly: 0xf3e8ff, spots: 0x9270dd, feet: 0x9d79e4, trim: 0x7fe3cd, blush: 0xff8fb4 },
    { skin: 0xffa868, belly: 0xfff0d2, spots: 0xf4823f, feet: 0xf58f4c, trim: 0xfff0a8, blush: 0xff7272 },
  ],
  threehorn: [
    { skin: 0xff8f9f, belly: 0xffe9e4, spots: 0xf26a84, feet: 0xf4768d, trim: 0xffd35c, blush: 0xf4506e },
    { skin: 0xffcf4d, belly: 0xfff6d4, spots: 0xf5ab2c, feet: 0xf5b235, trim: 0xff8b61, blush: 0xff8a70 },
    { skin: 0x45cdc4, belly: 0xdcfbf2, spots: 0x24aaa8, feet: 0x2eb5b0, trim: 0xffa0c0, blush: 0xff92a2 },
  ],
  plateback: [
    { skin: 0xa3dc62, belly: 0xf6fbd0, spots: 0x79bf44, feet: 0x83c74a, trim: 0xff9a4a, blush: 0xff8f90 },
    { skin: 0xf79ad0, belly: 0xffe8f6, spots: 0xe673b7, feet: 0xea7dbd, trim: 0x8b7bee, blush: 0xf0588f },
    { skin: 0x7fa2f7, belly: 0xe6edff, spots: 0x5c80e2, feet: 0x688be8, trim: 0xffd650, blush: 0xff94b0 },
  ],
};

function longneck(c: Coat): Plan {
  return {
    body: [
      blob(0.7, 0.56, 0.9, c.skin, 0, 0.58, -0.08),
      blob(0.54, 0.36, 0.72, c.belly, 0, 0.45, -0.06, 0.36, 0, 0, 2),
      blob(0.13, 0.11, 0.2, c.trim, 0, 0.865, 0.06),
      blob(0.14, 0.12, 0.2, c.trim, 0, 0.865, -0.18),
      blob(0.12, 0.1, 0.17, c.trim, 0, 0.82, -0.4),
      ...SIDES.flatMap(s => [
        blob(0.06, 0.19, 0.2, c.spots, s * 0.335, 0.66, -0.1),
        blob(0.06, 0.12, 0.13, c.spots, s * 0.33, 0.62, -0.32),
        blob(0.06, 0.1, 0.1, c.spots, s * 0.332, 0.7, 0.1),
      ]),
    ],
    head: [
      blob(0.4, 0.44, 0.4, c.skin, 0, 0.86, 0.3, 0.4, 0.3, 0, 3),
      blob(0.33, 0.5, 0.32, c.skin, 0, 1.1, 0.39, 0.4, 0.14, 0, 2),
      blob(0.23, 0.62, 0.08, c.belly, 0, 0.98, 0.53, 0.4, 0.1),
      blob(0.62, 0.48, 0.54, c.skin, 0, 1.44, 0.47, 0.36, 0, 0, 4),
      blob(0.46, 0.25, 0.22, c.belly, 0, 1.34, 0.71),
      blob(0.13, 0.1, 0.18, c.trim, 0, 1.685, 0.46),
      blob(0.12, 0.17, 0.1, c.trim, 0, 1.52, 0.2),
      blob(0.11, 0.16, 0.1, c.trim, 0, 1.13, 0.215),
      ...muzzle(1.345, 0.817, c.blush, 0.25, 0.675),
    ],
    eyes: eyesFor(0.215, 1.5, 0.69),
    tail: [
      blob(0.38, 0.36, 0.36, c.skin, 0, 0.56, -0.54),
      blob(0.27, 0.25, 0.34, c.skin, 0, 0.58, -0.75, 0.42, 0.2),
      blob(0.18, 0.17, 0.3, c.spots, 0, 0.66, -0.95, 0.45, 0.45),
    ],
    leg: { size: [0.25, 0.42, 0.27], colour: c.skin, foot: c.feet },
    hips: { x: 0.21, front: 0.21, back: -0.34 },
    pivots: { body: [0, 0.4, -0.08], head: [0, 0.78, 0.24], eyes: [0, 1.5, 0.695], tail: [0, 0.58, -0.42] },
  };
}

function threehorn(c: Coat): Plan {
  // Scallops round the edge of the frill.
  const scallops = [-100, -67, -33, 0, 33, 67, 100].map(deg => {
    const a = (deg * Math.PI) / 180;
    return blob(0.2, 0.2, 0.09, c.trim, Math.sin(a) * 0.47, 0.83 + Math.cos(a) * 0.41, 0.205, 0.45);
  });
  return {
    body: [
      blob(0.74, 0.56, 0.88, c.skin, 0, 0.53, -0.18),
      blob(0.58, 0.36, 0.72, c.belly, 0, 0.41, -0.17, 0.36, 0, 0, 2),
      ...SIDES.flatMap(s => [
        blob(0.06, 0.18, 0.19, c.spots, s * 0.355, 0.6, -0.24),
        blob(0.06, 0.12, 0.12, c.spots, s * 0.35, 0.55, -0.44),
      ]),
      blob(0.24, 0.05, 0.2, c.spots, 0.06, 0.805, -0.2),
      blob(0.14, 0.05, 0.13, c.spots, -0.13, 0.8, -0.4),
    ],
    head: [
      ...scallops,
      blob(0.98, 0.86, 0.16, c.spots, 0, 0.83, 0.21, 0.44),
      blob(0.8, 0.7, 0.1, c.belly, 0, 0.84, 0.27, 0.44),
      blob(0.7, 0.54, 0.5, c.skin, 0, 0.72, 0.46, 0.36, 0, 0, 4),
      blob(0.5, 0.27, 0.24, c.belly, 0, 0.59, 0.7),
      blob(0.13, 0.2, 0.13, CREAM, 0, 0.765, 0.765, 0.46, 0.35), // button horn on the nose
      ...SIDES.flatMap(s => [
        blob(0.15, 0.4, 0.15, CREAM, s * 0.19, 1.03, 0.58, 0.48, 0.5, -s * 0.16),
      ]),
      ...muzzle(0.585, 0.817, c.blush, 0.28, 0.66),
    ],
    eyes: eyesFor(0.25, 0.78, 0.66),
    tail: [
      blob(0.38, 0.34, 0.32, c.skin, 0, 0.5, -0.62),
      blob(0.24, 0.22, 0.28, c.skin, 0, 0.53, -0.8, 0.45, 0.3),
      blob(0.15, 0.15, 0.16, c.spots, 0, 0.6, -0.92, 0.48, 0.4),
    ],
    leg: { size: [0.27, 0.36, 0.29], colour: c.skin, foot: c.feet },
    hips: { x: 0.22, front: 0.1, back: -0.45 },
    pivots: { body: [0, 0.36, -0.18], head: [0, 0.62, 0.2], eyes: [0, 0.775, 0.655], tail: [0, 0.52, -0.52] },
  };
}

function plateback(c: Coat): Plan {
  // Soft diamonds standing on the back.
  const plate = (size: number, y: number, z: number): Blob =>
    blob(0.15, size, size, c.trim, 0, y, z, 0.3, Math.PI / 4);
  return {
    body: [
      blob(0.76, 0.66, 0.98, c.skin, 0, 0.59, -0.13, 0.4),
      blob(0.6, 0.38, 0.78, c.belly, 0, 0.43, -0.11, 0.36, 0, 0, 2),
      plate(0.28, 0.92, 0.14),
      plate(0.38, 1.02, -0.14),
      plate(0.3, 0.91, -0.43),
      ...SIDES.flatMap(s => [
        blob(0.06, 0.17, 0.18, c.spots, s * 0.365, 0.62, -0.12),
        blob(0.06, 0.12, 0.12, c.spots, s * 0.352, 0.6, -0.35),
      ]),
    ],
    head: [
      blob(0.42, 0.36, 0.34, c.skin, 0, 0.62, 0.32),
      blob(0.62, 0.5, 0.52, c.skin, 0, 0.78, 0.58, 0.36, 0, 0, 5),
      blob(0.46, 0.25, 0.22, c.belly, 0, 0.67, 0.83),
      plate(0.2, 1.04, 0.53),
      ...muzzle(0.675, 0.937, c.blush, 0.25, 0.785),
    ],
    eyes: eyesFor(0.215, 0.84, 0.79),
    tail: [
      blob(0.4, 0.36, 0.34, c.skin, 0, 0.52, -0.6),
      blob(0.28, 0.25, 0.32, c.skin, 0, 0.53, -0.8, 0.42, 0.2),
      blob(0.18, 0.17, 0.26, c.skin, 0, 0.6, -0.97, 0.45, 0.4),
      plate(0.19, 0.72, -0.72),
      ...SIDES.map(s => blob(0.13, 0.13, 0.13, c.trim, s * 0.1, 0.66, -1.02, 0.48)), // soft bobbles
    ],
    leg: { size: [0.26, 0.36, 0.28], colour: c.skin, foot: c.feet },
    hips: { x: 0.21, front: 0.17, back: -0.4 },
    pivots: { body: [0, 0.36, -0.12], head: [0, 0.62, 0.26], eyes: [0, 0.835, 0.795], tail: [0, 0.54, -0.48] },
  };
}

const PLANS: Record<DinoKind, (coat: Coat) => Plan> = { longneck, threehorn, plateback };

const material = new THREE.MeshLambertMaterial({ vertexColors: true });

/** A unit box with soft edges and smooth normals. */
function softBox({ size, round, detail }: Blob): THREE.BufferGeometry {
  // A thin block (a spot, a plate, the frill) needs no strips across its thickness.
  const middle = [...size].sort((a, b) => a - b)[1];
  const thin = size.map(s => s < middle * 0.66);
  const strips = thin.map(t => (t ? 1 : detail));
  const g = new THREE.BoxGeometry(1, 1, 1, strips[0], strips[1], strips[2]);
  g.deleteAttribute('uv');
  const p = g.attributes.position, n = g.attributes.normal;
  const v = new THREE.Vector3();
  const core = 0.5 - round;
  // Each point is pushed out from the corner of a smaller box, so all the strips go into the curves,
  // and the normals follow the true curve: that is what hides how few triangles there are.
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const side = v.toArray().map(q => (Math.abs(q) < 1e-6 ? 0 : Math.sign(q)));
    const out = v.clone().normalize();
    n.setXYZ(i, out.x, out.y, out.z);
    // The rim of a thin block keeps its full outline instead of being rounded away.
    out.fromArray(v.toArray().map((q, axis) => (thin[axis] ? q * 0.4 : q))).normalize();
    const at = out.toArray().map((q, axis) =>
      side[axis] * core + (thin[axis] ? side[axis] * Math.max(0.55, Math.abs(q)) : q) * round);
    p.setXYZ(i, at[0], at[1], at[2]);
  }
  return g;
}

/** The flat faces of a soft box as (nx, ny, nz, distance): a point behind all of them is inside it. */
function facesOf(g: THREE.BufferGeometry): Float32Array {
  const p = g.attributes.position, index = g.index!.array;
  const out = new Float32Array((index.length / 3) * 4);
  const plane = new THREE.Plane();
  const corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
  for (let t = 0; t < index.length; t += 3) {
    corner.forEach((c, i) => c.fromBufferAttribute(p, index[t + i]));
    plane.setFromCoplanarPoints(...corner);
    out.set([plane.normal.x, plane.normal.y, plane.normal.z, plane.constant], (t / 3) * 4);
  }
  return out;
}

/** Merged but unpainted blobs, and how many points each blob ended up with. */
interface Shape { geometry: THREE.BufferGeometry; counts: number[] }

/**
 * Merges blobs into one geometry whose origin is `pivot`, leaving out triangles buried in another blob
 * or in `backing` (blobs of the part this one sits on).
 */
function mergeBlobs(blobs: readonly Blob[], pivot: Vec, backing: readonly Blob[] = []): Shape {
  const v = new THREE.Vector3();
  const solids = [...blobs, ...backing];
  const softs = solids.map(softBox);
  const faces = softs.map(facesOf);
  const places = solids.map(b => new THREE.Matrix4().makeTranslation(...b.at)
    .multiply(new THREE.Matrix4().makeRotationZ(b.rz)).multiply(new THREE.Matrix4().makeRotationX(b.rx))
    .scale(new THREE.Vector3(...b.size)));
  const inverses = places.map(m => m.clone().invert());
  const inside = (i: number, x: number, y: number, z: number): boolean => {
    v.set(x, y, z).applyMatrix4(inverses[i]);
    if (Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) > 0.5) return false;
    const f = faces[i];
    for (let k = 0; k < f.length; k += 4) if (f[k] * v.x + f[k + 1] * v.y + f[k + 2] * v.z + f[k + 3] > 0) return false;
    return true;
  };

  const parts = blobs.map((b, self) => {
    const soft = softs[self];
    soft.applyMatrix4(places[self]);
    const p = soft.attributes.position;
    // Blobs are convex, so a triangle with all its corners inside one is wholly hidden by it.
    const buried = solids.map((_, i) => Array.from({ length: p.count },
      (_unused, k) => i !== self && inside(i, p.getX(k), p.getY(k), p.getZ(k))));
    const index = soft.index!.array;
    const kept: number[] = [];
    for (let t = 0; t < index.length; t += 3) {
      const [i, j, k] = [index[t], index[t + 1], index[t + 2]];
      if (!buried.some(h => h[i] && h[j] && h[k])) kept.push(i, j, k);
    }
    soft.setIndex(kept);
    const g = mergeVertices(soft);
    return g;
  });
  for (const g of softs) g.dispose();
  const merged = mergeGeometries(parts, false);
  const counts = parts.map(g => g.attributes.position.count);
  for (const g of parts) g.dispose();
  merged.translate(-pivot[0], -pivot[1], -pivot[2]);
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return { geometry: merged, counts };
}

/** A shape in one coat's colours. Coats share everything but the colours. */
function paint({ geometry, counts }: Shape, blobs: readonly Blob[]): THREE.BufferGeometry {
  const colour = new THREE.Color();
  const colours = new Float32Array(geometry.attributes.position.count * 3);
  let at = 0;
  blobs.forEach((b, i) => {
    colour.set(b.colour);
    for (let n = 0; n < counts[i]; n++, at += 3) colour.toArray(colours, at);
  });
  const g = new THREE.BufferGeometry();
  g.setIndex(geometry.index);
  g.setAttribute('position', geometry.attributes.position);
  g.setAttribute('normal', geometry.attributes.normal);
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  g.boundingBox = geometry.boundingBox;
  g.boundingSphere = geometry.boundingSphere;
  return g;
}

type Mould = 'body' | 'head' | 'eyes' | 'tail' | 'leg';
interface Model { plan: Plan; geometry: Record<Mould, THREE.BufferGeometry> }
const models = new Map<string, Model>();
const shapes = new Map<DinoKind, Record<Mould, Shape>>();

function modelFor(kind: DinoKind, variant: number): Model {
  const v = Math.abs(Math.floor(variant)) % DINO_VARIANTS;
  const key = `${kind}:${v}`;
  let m = models.get(key);
  if (!m) {
    const plan = PLANS[kind](COATS[kind][v]);
    const { body, head, eyes, tail, pivots } = plan;
    const [w, h, d] = plan.leg.size;
    const leg = [
      blob(w, h, d, plan.leg.colour, 0, h / 2 + 0.03, 0),
      blob(w + 0.03, 0.17, d + 0.05, plan.leg.foot, 0, 0.085, 0.02),
    ];
    let shape = shapes.get(kind);
    if (!shape) {
      shape = {
        body: mergeBlobs(body, pivots.body),
        head: mergeBlobs(head, pivots.head),
        eyes: mergeBlobs(eyes, pivots.eyes, head),
        tail: mergeBlobs(tail, pivots.tail),
        leg: mergeBlobs(leg, [0, h, 0]),
      };
      shapes.set(kind, shape);
    }
    m = {
      plan,
      geometry: {
        body: paint(shape.body, body),
        head: paint(shape.head, head),
        eyes: paint(shape.eyes, eyes),
        tail: paint(shape.tail, tail),
        leg: paint(shape.leg, leg),
      },
    };
    models.set(key, m);
  }
  return m;
}

/** What `animateDino` needs to know. It holds no GPU resources and dies with the group. */
interface Rig {
  parts: Record<PartName, THREE.Mesh>;
  rig: THREE.Group;
  hip: number;
  /** Half the depth of the foot, for keeping its corners out of the ground. */
  foot: number;
  bodyY: number;
  last: number;
  walk: number;
  happy: number;
}

/** A baby dinosaur: feet at y = 0, facing +z, no taller than DINO_MAX_HEIGHT. Parts are found by name. */
export function makeDino(kind: DinoKind, variant: number): THREE.Group {
  const { plan, geometry } = modelFor(kind, variant);
  const group = new THREE.Group();
  group.name = `dino-${kind}`;
  const rig = new THREE.Group();
  rig.name = 'rig';
  group.add(rig);

  const { pivots, hips } = plan;
  const hip = plan.leg.size[1];
  const add = (name: PartName, g: THREE.BufferGeometry, at: Vec, parent: THREE.Object3D, from: Vec = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    mesh.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
    parent.add(mesh);
    return mesh;
  };
  const body = add('body', geometry.body, pivots.body, rig);
  const head = add('head', geometry.head, pivots.head, body, pivots.body);
  const parts: Record<PartName, THREE.Mesh> = {
    body, head,
    eyes: add('eyes', geometry.eyes, pivots.eyes, head, pivots.head),
    tail: add('tail', geometry.tail, pivots.tail, body, pivots.body),
    legFL: add('legFL', geometry.leg, [hips.x, hip, hips.front], rig),
    legFR: add('legFR', geometry.leg, [-hips.x, hip, hips.front], rig),
    legBL: add('legBL', geometry.leg, [hips.x, hip, hips.back], rig),
    legBR: add('legBR', geometry.leg, [-hips.x, hip, hips.back], rig),
  };
  const state: Rig = {
    parts, rig, hip, foot: geometry.leg.boundingBox!.max.z, bodyY: body.position.y, last: NaN, walk: 0, happy: 0,
  };
  group.userData.dino = state;
  return group;
}

const STRIDE = 5; // radians per second: slow little steps
const LEG_SWING = 0.42;
const HOP_RATE = 6.5;
const HOP_HEIGHT = 0.16;
const BLINK_EVERY = 3.7;
const BLINK_FOR = 0.16;
const EASE_RATE = 9;

/**
 * Poses a dinosaur for a moment in time. Only the parts inside the group move, so the caller keeps
 * the group's own position and turn. Changing state eases over about a third of a second.
 * Give each dinosaur its own time offset so that they do not all blink and nod together.
 */
export function animateDino(group: THREE.Group, seconds: number, state: DinoState): void {
  const d = group.userData.dino as Rig | undefined;
  if (!d) return;
  const { parts } = d;
  // The first call, and time running backwards, go straight to the pose.
  const dt = seconds - d.last;
  const ease = dt >= 0 ? 1 - Math.exp(-dt * EASE_RATE) : 1;
  d.last = seconds;
  d.walk += ((state === 'walk' ? 1 : 0) - d.walk) * ease;
  d.happy += ((state === 'happy' ? 1 : 0) - d.happy) * ease;
  const { walk, happy } = d;
  const calm = 1 - Math.max(walk, happy);

  const step = seconds * STRIDE;
  const hop = Math.abs(Math.sin(seconds * HOP_RATE));
  d.rig.position.y = happy * hop * HOP_HEIGHT;

  // Diagonal legs swing together. A forward-moving foot is picked up, and a tilted one is raised so
  // that its corner never dips into the ground.
  DINO_LEGS.forEach((name, i) => {
    const phase = step + (i === 0 || i === 3 ? 0 : Math.PI);
    const angle = -Math.sin(phase) * LEG_SWING * walk;
    const dip = d.hip * Math.cos(angle) + d.foot * Math.abs(Math.sin(angle)) - d.hip;
    const leg = parts[name];
    leg.rotation.x = angle;
    leg.position.y = d.hip + Math.max(0, dip) + Math.max(0, Math.cos(phase)) * 0.05 * walk;
  });

  const breath = Math.sin(seconds * 1.9);
  parts.body.position.y = d.bodyY + breath * 0.008 * calm + Math.abs(Math.sin(step)) * 0.025 * walk;
  parts.body.rotation.z = Math.sin(step) * 0.045 * walk + Math.sin(seconds * HOP_RATE) * 0.06 * happy;

  parts.head.rotation.x = Math.sin(seconds * 1.1) * 0.05 * calm + Math.sin(step * 2) * 0.04 * walk
    + (Math.sin(seconds * HOP_RATE * 2) * 0.07 - 0.08) * happy;
  parts.head.rotation.z = Math.sin(seconds * 0.6) * 0.05 * calm + Math.sin(seconds * HOP_RATE) * 0.09 * happy;

  parts.tail.rotation.y = Math.sin(seconds * 1.6) * 0.16 * calm + Math.sin(step) * 0.22 * walk
    + Math.sin(seconds * HOP_RATE * 2) * 0.4 * happy;

  const blink = seconds - Math.floor(seconds / BLINK_EVERY) * BLINK_EVERY;
  parts.eyes.scale.y = blink < BLINK_FOR ? 1 - 0.88 * Math.sin((blink / BLINK_FOR) * Math.PI) : 1;
}

/** Frees the shared geometry (tests, hot reload). Dinosaurs made later build it again. */
export function disposeDinoGeometry(): void {
  for (const m of models.values()) for (const g of Object.values(m.geometry)) g.dispose();
  models.clear();
  shapes.clear();
}
