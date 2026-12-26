import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type DinoFolkId = 'mossy' | 'dot' | 'biscuit' | 'nan';

const coats = {
  mossy:   { skin: 0x71ce88, trim: 0x38a572, belly: 0xfff2b4, phase: 0 },
  dot:     { skin: 0xff99ac, trim: 0xe95782, belly: 0xffdfcd, phase: 1.7 },
  biscuit: { skin: 0xffb451, trim: 0xee8041, belly: 0xffebbb, phase: 3.1 },
  nan:     { skin: 0xb69aed, trim: 0x8464c5, belly: 0xf5dcff, phase: 4.6 },
};
const material = new THREE.MeshLambertMaterial({ vertexColors: true });
const templates = new Map<DinoFolkId, THREE.Group>();
const sides = [-1, 1];
const cocoa = 0x39243c, milk = 0xfff6dd;

// Draw each part in thousandths of a block, then merge around its animation pivot.
class Part {
  private shapes: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, colour: number, x: number, y: number, z: number, tilt = 0, pitch = 0) {
    g.rotateX(pitch).rotateZ(tilt).translate(x, y, z);
    g.deleteAttribute('uv');
    const c = new THREE.Color(colour);
    const colours = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colours.length; i += 3) c.toArray(colours, i);
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    this.shapes.push(g);
  }

  block(colour: number, w: number, h: number, d: number, x: number, y: number, z: number,
    tilt = 0, pitch = 0, detail = 2) {
    const g = new THREE.BoxGeometry(1, 1, 1, detail, detail, detail);
    if (detail > 1) {
      const { position, normal } = g.attributes;
      const v = new THREE.Vector3();
      // Round the corners while keeping broad faces for painted details.
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).normalize();
        normal.setXYZ(i, v.x, v.y, v.z);
        const round = (q: number) => Math.sign(q) * .18 + q * .32;
        position.setXYZ(i, round(v.x), round(v.y), round(v.z));
      }
    }
    this.add(g.scale(w, h, d), colour, x, y, z, tilt, pitch);
  }

  mesh(name: string, y = 0, x = 0) {
    const geometry = mergeGeometries(this.shapes)!.translate(-x, -y, 0).scale(.001, .001, .001);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x / 1000, y / 1000, 0);
    return mesh;
  }
}

function face(head: Part, id: DinoFolkId, y: number) {
  const { skin, belly } = coats[id];
  const granny = id === 'nan';
  head.block(skin, 860, 640, 680, 0, y, 80, 0, 0, 4);
  head.block(granny ? 0xffbc52 : belly, granny ? 640 : 510, granny ? 160 : 236, 280, 0, y - 125, 420);
  head.block(0x85374a, 132, 28, 22, 0, y - 160, 559, 0, 0, 1);
  for (const s of sides) {
    head.block(0x85374a, 72, 28, 24, s * 86, y - 141, 554, s * .64, 0, 1);
    head.add(new THREE.CircleGeometry(15, 8), 0xb76459, s * 63, y - 94, 561);
    head.block(0xff7283, 143, 86, 102, s * 310, y - 69, 368);
    const x = s * 193;
    head.block(cocoa, 151, 186, 98, x, y + 61, 409);
    head.block(0xffffff, 56, 61, 26, x - 19, y + 96, 453);
    head.add(new THREE.CircleGeometry(13, 8), milk, x + 22, y + 31, 457);
    if (granny) {
      head.add(new THREE.RingGeometry(121, 142, 20), 0x62375d, x, y + 61, 473);
      head.block(0x62375d, 23, 24, 258, s * 347, y + 69, 351, 0, 0, 1);
    }
  }
  if (granny) head.block(0x62375d, 122, 25, 22, 0, y + 64, 471, 0, 0, 1);
}

function gardener(body: Part, hat: Part, hand: Part) {
  body.block(coats.mossy.skin, 374, 657, 375, 0, 1030, 10);
  body.block(coats.mossy.belly, 214, 494, 96, 0, 1030, 168);
  for (const y of [982, 1130, 1278]) body.block(coats.mossy.trim, 133, 136, 160, 0, y, -176);
  hat.add(new THREE.CylinderGeometry(531, 540, 66, 16), 0xffce62, 0, 1770, 54);
  hat.block(0xffdc83, 690, 297, 633, 0, 1855, 56);
  hat.add(new THREE.CylinderGeometry(320, 342, 82, 16), 0xe77544, 0, 1834, 56);
  // Daisy tucked into the ribbon.
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5;
    hat.add(new THREE.CircleGeometry(39, 8), milk, 221 + 54 * Math.sin(a), 1882 + 54 * Math.cos(a), 359);
  }
  hat.add(new THREE.CircleGeometry(39, 10), 0xffab22, 221, 1882, 361);
  const blue = 0x36b4cc;
  hand.block(blue, 378, 302, 308, -492, 413, 328);
  hand.block(0x88eced, 390, 58, 322, -492, 553, 328);
  hand.add(new THREE.TorusGeometry(132, 25, 4, 10, Math.PI), blue, -492, 558, 328);
  hand.block(blue, 96, 339, 100, -743, 479, 328, .88);
  hand.block(0xffcc55, 170, 96, 163, -868, 588, 328, .88);
  hand.add(new THREE.CircleGeometry(60, 10), 0x9cf5ee, -492, 413, 484);
}

function painter(body: Part, head: Part, hat: Part) {
  head.block(coats.dot.trim, 1190, 945, 225, 0, 1418, -153, 0, 0, 3);
  for (const s of sides) {
    for (const [x, y] of [[511, 1400], [461, 1610], [317, 1770]]) {
      head.add(new THREE.SphereGeometry(94, 6, 3), 0xffbe70, s * x, y, -112);
    }
    head.block(milk, 134, 246, 145, s * 275, 1553, 331, -s * .27, .4);
    body.block(0x4277ae, 75, 281, 59, s * 178, 908, 264, -s * .22, 0, 1);
  }
  head.block(milk, 112, 161, 121, 0, 1340, 492, 0, .45);
  hat.block(0x443372, 596, 115, 524, 0, 1633, 91);
  hat.block(0x6350ad, 815, 244, 686, 72, 1711, 92, -.19);
  hat.block(0x443372, 84, 103, 81, 14, 1832, 92, -.19);
  body.block(0x4277ae, 581, 593, 173, 0, 660, 285);
  for (const [x, y, colour] of [[-143, 710, 0xffce32], [117, 570, 0x44ebce], [63, 827, 0xff7495]]) {
    body.add(new THREE.CircleGeometry(57, 9), colour, x, y, 372);
    body.add(new THREE.CircleGeometry(22, 7), colour, x + 62, y + 53, 372);
    body.block(colour, 31, 101, 15, x - 20, y - 49, 372, 0, 0, 1);
  }
}

function cook(body: Part, head: Part, hand: Part) {
  const red = 0xe94640;
  for (const [y, z, size] of [[1650, -72, 277], [1490, -277, 305], [1180, -380, 310],
    [868, -414, 276], [678, -586, 210], [664, -770, 144]]) {
    (y > 1300 ? head : body).block(0xf16a42, size, size, 150, 0, y, z, Math.PI / 4, -.45);
  }
  for (const s of sides) head.block(0xff8750, 202, 261, 165, s * 222, 1614, -6, -s * .49);
  body.block(red, 847, 184, 758, 0, 989, 0);
  body.block(0xff6251, 175, 176, 144, 124, 942, 380);
  body.block(red, 111, 279, 89, 69, 812, 383, -.42);
  body.block(red, 107, 215, 86, 201, 848, 381, .62);
  hand.block(0xbb6b36, 77, 796, 74, -530, 758, 308, .31);
  hand.block(0xde9048, 254, 351, 108, -660, 1151, 308, .31);
  hand.block(0xb96637, 165, 239, 45, -660, 1151, 345, .31);
}

function granny(body: Part, head: Part) {
  head.block(0xeee5ff, 354, 317, 336, 0, 1538, -126);
  head.block(0x549c95, 369, 77, 332, 0, 1479, -114);
  body.block(0x38988e, 943, 354, 743, 0, 843, 0);
  for (const s of sides) {
    body.block(0x65cdb0, 500, 186, 154, s * 203, 837, 297, s * .36);
    for (let i = 0; i < 4; i++) {
      const x = s * (76 + i * 79), y = 695 + i * 28;
      body.block(milk, 31, 77, 30, x, y, 367, -.32, 0, 1);
      body.block(milk, 31, 77, 30, x + 24, y, 368, .32, 0, 1);
    }
  }
  body.block(0xffc647, 150, 150, 77, 0, 773, 394, .785);
}

function build(id: DinoFolkId) {
  const { skin, trim, belly } = coats[id];
  const body = new Part(), head = new Part(), hat = new Part();
  const group = new THREE.Group();
  const y = { mossy: 1510, dot: 1360, biscuit: 1320, nan: 1220 }[id];
  const width = id === 'biscuit' ? 863 : id === 'mossy' ? 692 : 774;
  body.block(skin, width, 846, 675, 0, 655, 0, 0, 0, 3);
  body.block(belly, width * .69, 600, 229, 0, 613, 236);
  body.block(skin, 441, 386, 572, 0, 505, -380);
  body.block(trim, 247, 239, 412, 0, 561, -681, 0, .35);
  face(head, id, y);
  for (const s of sides) {
    body.block(skin, 294, 403, 302, s * 189, 262, 0);
    body.block(trim, 337, 208, 446, s * 189, 104, 66);
    const arm = new Part();
    const x = s * width / 2;
    arm.block(skin, 227, 413, 245, x, 737, 82, s * .17, -.44);
    arm.block(skin, 245, 232, 252, x + s * 42, 602, 233);
    if (s < 0) {
      if (id === 'mossy') gardener(body, hat, arm);
      if (id === 'biscuit') cook(body, head, arm);
    }
    group.add(arm.mesh(s < 0 ? 'armL' : 'armR', 886, x));
  }
  if (id === 'dot') painter(body, head, hat);
  if (id === 'nan') granny(body, head);
  const neck = y - 260;
  const skull = head.mesh('head', neck);
  group.add(body.mesh('body'), skull);
  if (id === 'mossy' || id === 'dot') {
    const brim = hat.mesh('hat', y + 260);
    brim.position.y -= neck / 1000;
    skull.add(brim);
  }
  return group;
}

export function makeDinoFolk(id: DinoFolkId): THREE.Group {
  if (!templates.has(id)) templates.set(id, build(id));
  const model = templates.get(id)!.clone();
  model.userData.phase = coats[id].phase;
  model.traverse(part => {
    if (part.name) model.userData[part.name] = part;
  });
  return model;
}
