import * as THREE from 'three';
import { FossilPart } from './professorFossil';

type Kind = 'threeHorn' | 'plateBack' | 'longNeck';
const ivory = 0xfff3d6, cream = 0xffe4ae, biscuit = 0xe4b678;

function stand() {
  const wood = new FossilPart();
  wood.block(0x854731, 1330, 108, 3930, 0, 54, 0, 0, 0, 1);
  for (const x of [-460, 0, 460]) {
    wood.block(x ? 0xce8046 : 0xe09450, 453, 92, 4000, x, 154, 0, 0, 0, 1);
  }
  // A little brass mount supports the first find before the legs arrive.
  wood.block(0xc78936, 59, 900, 59, 0, 650, -1230, 0, 0, 1);
  return wood.mesh('stand');
}

function tail() {
  const part = new FossilPart();
  part.add(new THREE.CylinderGeometry(104, 43, 1360, 6).rotateX(Math.PI / 2),
    biscuit, 0, 1090, -1230);
  for (let i = 0; i < 6; i++) {
    const r = 187 - i * 19;
    part.add(new THREE.SphereGeometry(r, 6, 3).scale(1, 1, 163 / r),
      i % 2 ? ivory : cream, 0, 1090, -650 - i * 234);
  }
  return part.mesh('tail');
}

function legs(z: number) {
  const pair = new FossilPart();
  pair.block(cream, 805, 172, 189, 0, 1080, z, 0, 0, 1);
  for (const x of [-355, 355]) {
    pair.block(ivory, 293, 206, 380, x, 303, z + 42);
    for (const y of [678, 1080]) {
      pair.add(new THREE.SphereGeometry(148, 6, 3), cream, x, y, z);
      pair.add(new THREE.CylinderGeometry(92, 72, 400, 6, 1, true), ivory, x, y - 200, z);
    }
  }
  return pair.mesh(z < 0 ? 'backLegs' : 'frontLegs');
}

function ribs() {
  const part = new FossilPart();
  part.block(cream, 263, 225, 1690, 0, 1170, 0);
  for (const z of [-390, -130, 130, 390]) {
    const outer = Math.abs(z) > 200;
    const rib = new THREE.TorusGeometry(359, 65, 4, 10).rotateZ(Math.PI / 2);
    rib.scale(outer ? 1 : 1.2, outer ? .86 : 1, 1);
    part.add(rib, ivory, 0, outer ? 865 : 811, z);
  }
  return part.mesh('ribs');
}

function crest(kind: Kind) {
  const part = new FossilPart();
  if (kind === 'longNeck') {
    for (let i = 0; i < 6; i++) {
      const size = 360 - i * 20;
      part.block(i % 2 ? ivory : cream, size, 289, size, 0, 1220 + i * 207, 720 + i * 104, 0, .46);
    }
  } else {
    part.block(ivory, 342, 300, 662, 0, 1120, 894, 0, .19);
    if (kind === 'threeHorn') {
      part.block(cream, 1270, 1120, 210, 0, 1310, 1010);
      for (let i = -3; i <= 3; i++) {
        const a = i * .52;
        part.add(new THREE.SphereGeometry(139, 6, 3), ivory,
          567 * Math.sin(a), 1310 + 504 * Math.cos(a), 1020);
      }
    } else {
      for (const [z, size] of [[-1290, 245], [-892, 373], [-490, 500], [-35, 609], [410, 490], [795, 315]]) {
        part.block(z < 0 ? cream : ivory, 177, size, size, 0,
          (z < -840 ? 1170 : 1230) + size * .33, z, 0, Math.PI / 4);
      }
    }
  }
  return part.mesh(kind === 'longNeck' ? 'neck' : kind === 'threeHorn' ? 'frill' : 'plates');
}

function skull(kind: Kind) {
  const head = new FossilPart();
  const y = kind === 'longNeck' ? 2420 : 1130;
  head.block(ivory, 898, 696, 736, 0, y, 1390, 0, 0, 4);
  head.block(cream, 572, 265, 360, 0, y - 146, 1732);
  head.smile(y - 183, 1912);
  for (const s of [-1, 1]) {
    // Warm recessed sockets with a pale rim and a small reflected light.
    const x = s * 222;
    head.add(new THREE.SphereGeometry(119, 8, 3).scale(1, 1, .63), biscuit, x, y + 80, 1702);
    head.add(new THREE.CircleGeometry(95, 16), 0x604049, x, y + 80, 1778);
    head.add(new THREE.CircleGeometry(24, 8), ivory, x - 28, y + 115, 1780);
    if (kind === 'threeHorn') {
      head.add(new THREE.CylinderGeometry(26, 104, 392, 8).rotateX(.54).rotateZ(-s * .18),
        ivory, s * 235, y + 433, 1585);
    }
  }
  if (kind === 'threeHorn') {
    head.add(new THREE.CylinderGeometry(24, 81, 191, 8).rotateX(.42), ivory, 0, y + 65, 1825);
  }
  return head.mesh('skull');
}

export function makeSkeleton(kind: Kind): { group: THREE.Group; bones: THREE.Object3D[] } {
  const group = new THREE.Group();
  const bones = [tail(), legs(-597), ribs(), legs(597), crest(kind), skull(kind)];
  for (const bone of bones) bone.visible = false;
  group.add(stand(), ...bones);
  return { group, bones };
}
