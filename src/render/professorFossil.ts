import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const material = new THREE.MeshLambertMaterial({ vertexColors: true });

// One draw call per independently visible part. Dimensions in thousandths of a block.
export class FossilPart {
  private shapes: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, colour: number, x: number, y: number, z: number) {
    g.deleteAttribute('uv');
    const c = new THREE.Color(colour);
    const colours = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colours.length; i += 3) c.toArray(colours, i);
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    this.shapes.push(g.translate(x, y, z));
  }

  block(colour: number, w: number, h: number, d: number, x: number, y: number, z: number,
    tilt = 0, pitch = 0, detail = 2) {
    const g = new THREE.BoxGeometry(1, 1, 1, detail, detail, detail);
    if (detail > 1) {
      const { position, normal } = g.attributes;
      const v = new THREE.Vector3();
      const round = (q: number) => Math.sign(q) * .18 + q * .32;
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).normalize();
        normal.setXYZ(i, v.x, v.y, v.z);
        position.setXYZ(i, round(v.x), round(v.y), round(v.z));
      }
    }
    this.add(g.scale(w, h, d).rotateX(pitch).rotateZ(tilt), colour, x, y, z);
  }

  smile(y: number, z: number) {
    this.block(0x85374a, 132, 28, 22, 0, y, z, 0, 0, 1);
    for (const s of [-1, 1]) {
      this.block(0x85374a, 72, 28, 24, s * 86, y + 19, z - 5, s * .64, 0, 1);
      this.add(new THREE.CircleGeometry(15, 8), 0xb76459, s * 63, y + 66, z + 1);
    }
  }

  mesh(name: string) {
    const geometry = mergeGeometries(this.shapes)!.scale(.001, .001, .001);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    return mesh;
  }
}

const gold = 0xffce45, midnight = 0x24265e;

function wizardHat() {
  const hat = new FossilPart();
  hat.add(new THREE.CylinderGeometry(449, 456, 55, 20), midnight, 0, 1445, 80);
  hat.add(new THREE.CylinderGeometry(458, 458, 12, 20, 1, true), gold, 0, 1430, 80);
  // Lean the point to one side, keeping the brim level.
  const crown = new THREE.ConeGeometry(310, 440, 20).translate(0, 220, 0);
  crown.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, .32, 0, 0, 0));
  hat.add(crown, midnight, 0, 1460, 80);
  hat.add(new THREE.CylinderGeometry(264, 310, 65, 20, 1, true), 0x6653ba, 13, 1505, 80);
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    const h = i % 2 ? 234 : 146;
    const r = 310 * (1 - h / 440) + 4;
    const star = new THREE.CircleGeometry(i % 2 ? 39 : 60, 10, Math.PI / 2);
    const p = star.attributes.position;
    for (let j = 2; j <= 10; j += 2) p.setXY(j, p.getX(j) * .48, p.getY(j) * .48);
    star.rotateX(-Math.atan(310 / 440)).rotateY(a);
    star.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, .32, 0, 0, 0));
    hat.add(star, gold, h * .32 + r * Math.sin(a), 1460 + h, 80 + r * Math.cos(a));
  }
  return hat.mesh('hat');
}

export function makeProfessorFossil(): THREE.Group {
  const group = new THREE.Group();
  const body = new FossilPart(), head = new FossilPart();
  const skin = 0xaa73ec, trim = 0x814ec7, belly = 0xf7dcff;
  body.block(skin, 667, 610, 622, 0, 444, -32, 0, 0, 3);
  body.block(belly, 445, 440, 194, 0, 422, 192);
  body.block(skin, 380, 310, 503, 0, 381, -378);
  body.block(trim, 213, 193, 354, 0, 443, -662, 0, .46);
  body.block(skin, 329, 660, 330, 0, 840, 21, 0, .12);
  body.block(belly, 189, 474, 88, 0, 835, 162, 0, .12);
  for (const y of [740, 856, 972]) body.block(trim, 109, 114, 138, 0, y, -135);

  head.block(skin, 780, 550, 620, 0, 1200, 80, 0, 0, 4);
  head.block(belly, 454, 202, 256, 0, 1086, 390);
  head.smile(1054, 518);
  head.block(gold, 112, 24, 22, 0, 1260, 444, 0, 0, 1);
  for (const s of [-1, 1]) {
    body.block(skin, 255, 306, 259, s * 165, 201, -18);
    body.block(trim, 296, 176, 371, s * 165, 88, 41);
    body.block(skin, 201, 334, 219, s * 324, 493, 110, s * .26, -.51);
    body.block(skin, 205, 190, 213, s * 350, 394, 222);
    head.block(0xff839d, 132, 78, 98, s * 285, 1121, 340);
    const x = s * 174;
    head.block(0x39243c, 136, 165, 104, x, 1254, 375);
    head.add(new THREE.CircleGeometry(26, 10), 0xffffff, x - 16, 1284, 428);
    head.add(new THREE.CircleGeometry(12, 8), 0xfff6dd, x + 19, 1224, 428);
    head.add(new THREE.RingGeometry(108, 132, 24), gold, x, 1254, 445);
    head.block(gold, 23, 22, 289, s * 296, 1254, 304, 0, 0, 1);
  }
  group.add(body.mesh('body'), head.mesh('head'), wizardHat());
  return group;
}
