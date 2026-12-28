import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makePalModel } from './characters';

export const COMPANION_IDS = ['pip', 'puppy', 'kitten', 'bunny', 'dino'] as const;
export type CompanionId = typeof COMPANION_IDS[number];
type Animal = Exclude<CompanionId, 'pip'>;
type Part = THREE.BufferGeometry[];

// Dimmed a little: these pale coats would otherwise burn out to white in the outdoor sun.
const material = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xcfcfcf });
const sides = [-1, 1];
const milk = 0xfffaf1;
const cocoa = 0x392636;
const pink = 0xff99a6;
const coats = {
  puppy:  { fur: 0xffbc49, bib: 0xffe8af, trim: 0xc26a29 },
  kitten: { fur: 0xa6afbf, bib: milk, trim: 0x59657d },
  bunny:  { fur: 0xffe6c4, bib: milk, trim: 0xffacb2 },
  dino:   { fur: 0x75dfb8, bib: 0xe3ffcb, trim: 0x28b3a1 },
};

function paint(part: Part, shape: THREE.BufferGeometry, colour: number) {
  const c = new THREE.Color(colour);
  const count = shape.attributes.position.count;
  const colours = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  for (let i = 0; i < count; i++) colours.setXYZ(i, c.r, c.g, c.b);
  shape.setAttribute('color', colours);
  part.push(shape);
}

// Two strips per face for small shapes, three for the broad flat faces of the head and body.
// The normals follow the curve even where two faces have separate vertices.
function block(part: Part, colour: number, w: number, h: number, d: number,
  x: number, y: number, z: number, round = 0.32, rz = 0, rx = 0) {
  const strips = round === 0 ? 1 : Math.max(w, h, d) > 0.5 ? 3 : 2;
  const g = new THREE.BoxGeometry(1, 1, 1, strips, strips, strips);
  const { position, normal } = g.attributes;
  const v = new THREE.Vector3();
  if (round) {
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).normalize();
      normal.setXYZ(i, v.x, v.y, v.z);
      const edge = (q: number) => Math.sign(q) * (0.5 - round) + q * round;
      position.setXYZ(i, edge(v.x), edge(v.y), edge(v.z));
    }
  }
  g.scale(w, h, d).rotateX(rx).rotateZ(rz).translate(x, y, z);
  paint(part, g, colour);
}

// Model coordinates throughout, with the front of the face towards +z.
function face(head: Part, id: Animal) {
  const { fur, bib } = coats[id];
  const snout = id === 'dino' || id === 'puppy';
  const front = snout ? 0.9 : 0.84;
  block(head, fur, 0.68, 0.57, 0.58, 0, 0.84, 0.51, 0.29);
  block(head, bib, snout ? 0.37 : 0.3, 0.2, 0.2, 0, 0.735, front - 0.1);
  for (const s of sides) {
    const x = s * 0.166;
    block(head, cocoa, 0.15, 0.193, 0.133, x, 0.907, 0.765, 0.41);
    block(head, 0xffffff, 0.052, 0.06, 0.036, x - 0.019, 0.941, 0.821, 0.38);
    block(head, 0xffffff, 0.022, 0.022, 0.023, x + 0.022, 0.88, 0.824, 0);
    block(head, pink, 0.107, 0.068, 0.107, s * 0.231, 0.771, 0.742, 0.41);
    block(head, cocoa, 0.047, 0.018, 0.022, s * 0.047, 0.709, front - 0.006, 0, s * 0.63);
    if (id === 'dino') {
      block(head, 0x358778, 0.027, 0.03, 0.027, s * 0.056, 0.768, front - 0.008, 0);
    }
  }
  block(head, cocoa, 0.068, 0.018, 0.023, 0, 0.697, front - 0.003, 0);
  if (id !== 'dino') {
    block(head, id === 'puppy' ? cocoa : 0xe57685, 0.088, 0.058, 0.055, 0, 0.772, front, 0.37);
  }
}

function puppy(body: Part, head: Part, tail: Part) {
  const { fur, bib, trim } = coats.puppy;
  for (const s of sides) {
    block(head, trim, 0.185, 0.455, 0.295, s * 0.338, 0.846, 0.47, 0.38, s * 0.22, -0.19);
  }
  block(body, 0x358bff, 0.55, 0.144, 0.31, 0, 0.554, 0.307, 0.24, 0, 0.24);
  block(body, 0xffcf48, 0.099, 0.108, 0.045, 0, 0.476, 0.46, 0.47);
  // A swept-up tail leaning to one side mid-wag.
  block(tail, fur, 0.165, 0.18, 0.39, 0.048, 0.581, -0.51, 0.35, -0.45, 0.68);
  block(tail, bib, 0.152, 0.166, 0.245, 0.147, 0.77, -0.659, 0.42, -0.48, 1.23);
}

function kitten(body: Part, head: Part, tail: Part) {
  const { fur, trim } = coats.kitten;
  for (const s of sides) {
    const ear = (r: number, h: number, z: number, colour: number) => {
      const g = new THREE.ConeGeometry(r, h, 4);
      g.rotateY(Math.PI / 4).scale(1, 1, 0.77).rotateZ(-s * 0.23).translate(s * 0.207, 1.144, z);
      paint(head, g, colour);
    };
    ear(0.162, 0.322, 0.505, fur);
    ear(0.088, 0.191, 0.555, pink);
    block(head, trim, 0.044, 0.099, 0.076, s * 0.079, 1.058, 0.737, 0, -s * 0.19);
  }
  block(head, trim, 0.05, 0.136, 0.071, 0, 1.047, 0.745, 0);
  for (const z of [-0.22, -0.063, 0.094]) {
    block(body, trim, 0.546, 0.19, 0.075, 0, 0.608, z, 0.26);
  }
  const curl = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.49, -0.31), new THREE.Vector3(0, 0.62, -0.57),
    new THREE.Vector3(0.03, 0.939, -0.637), new THREE.Vector3(0.19, 1.035, -0.615),
    new THREE.Vector3(0.292, 0.922, -0.587),
  ]);
  paint(tail, new THREE.TubeGeometry(curl, 11, 0.067, 6), trim);
  block(tail, milk, 0.151, 0.17, 0.153, 0.29, 0.903, -0.584, 0.46);
}

function bunny(_body: Part, head: Part, tail: Part) {
  const { fur, trim } = coats.bunny;
  for (const s of sides) {
    const h = s < 0 ? 0.55 : 0.416;
    block(head, fur, 0.177, h, 0.145, s * 0.154, 1.045 + h / 2, 0.49, 0.34, -s * 0.14);
    block(head, trim, 0.089, h - 0.117, 0.062, s * 0.154, 1.045 + h / 2, 0.55, 0.36, -s * 0.14);
  }
  block(head, fur, 0.174, 0.238, 0.151, 0.211, 1.386, 0.6, 0.38, 0.37, -0.73);
  block(tail, milk, 0.287, 0.278, 0.285, 0, 0.543, -0.454, 0.49);
}

function dino(body: Part, head: Part, tail: Part) {
  const { fur, trim } = coats.dino;
  for (const [y, z, size] of [[0.699, 0.093, 0.176], [0.71, -0.107, 0.197], [0.657, -0.295, 0.152]]) {
    block(body, trim, 0.105, size, size, 0, y, z, 0.36, 0, Math.PI / 4);
  }
  block(tail, fur, 0.32, 0.268, 0.377, 0, 0.468, -0.452, 0.36, 0, 0.12);
  block(tail, fur, 0.185, 0.169, 0.24, 0, 0.523, -0.641, 0.41, 0, 0.52);
  // Lower alternating points of the shell rim to give the hatchling a cracked cap.
  const shell = new THREE.SphereGeometry(1, 12, 4, 0, 2 * Math.PI, 0, Math.PI / 2);
  const p = shell.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < 0.01 && i % 2) p.setY(i, -0.43);
  }
  shell.scale(0.242, 0.193, 0.23).rotateZ(-0.15).translate(0.037, 1.064, 0.509);
  paint(head, shell, milk);
}

const decorate = { puppy, kitten, bunny, dino };

function build(id: Animal) {
  const body: Part = [], head: Part = [], tail: Part = [], leg: Part = [];
  const { fur, bib } = coats[id];
  block(body, fur, 0.536, 0.484, 0.82, 0, 0.461, 0);
  block(body, bib, 0.367, 0.339, 0.192, 0, 0.418, 0.345);
  block(leg, fur, 0.165, 0.262, 0.172, 0, -0.126, 0);
  block(leg, bib, 0.19, 0.139, id === 'bunny' ? 0.27 : 0.212, 0, -0.2705, 0.023);
  face(head, id);
  decorate[id](body, head, tail);
  return {
    body: mergeGeometries(body),
    head: mergeGeometries(head).translate(0, -0.75, -0.42),
    tail: mergeGeometries(tail).translate(0, -0.5, 0.36),
    leg: mergeGeometries(leg),
  };
}

const cache = new Map<Animal, ReturnType<typeof build>>();

export function makeCompanionModel(id: CompanionId): THREE.Group {
  if (id === 'pip') return makePalModel();
  let parts = cache.get(id);
  if (!parts) { parts = build(id); cache.set(id, parts); }

  const model = new THREE.Group();
  const head = new THREE.Mesh(parts.head, material);
  const tail = new THREE.Mesh(parts.tail, material);
  head.position.set(0, 0.75, 0.42);
  tail.position.set(0, 0.5, -0.36);
  model.add(new THREE.Mesh(parts.body, material), head, tail);

  // Pip's diagonal trot expects back-left, front-left, back-right, front-right.
  const legs: THREE.Mesh[] = [];
  for (const x of [-0.15, 0.15]) {
    for (const z of [-0.265, 0.265]) {
      const leg = new THREE.Mesh(parts.leg, material);
      leg.position.set(x, 0.34, z);
      legs.push(leg);
      model.add(leg);
    }
  }
  model.userData = { head, tail, legs };
  return model;
}
