import * as THREE from 'three';
import { box, mergeStatic } from './characters';

interface Colours {
  skin: number;
  shirt: number;
  trousers: number;
  shoes: number;
  eyes: number;
  cheeks: number;
  mouth: number;
}

function child(colours: Colours) {
  const model = new THREE.Group();
  const legL = new THREE.Group();
  const armL = new THREE.Group();
  const head = new THREE.Group();

  // Keep the hip and shoulder pivots. The larger head meets the shirt at the collar.
  legL.position.set(-0.13, 0.5, 0);
  box(0.224, 0.47, 0.252, colours.trousers, 0, -0.218, 0, legL);
  box(0.254, 0.112, 0.334, colours.shoes, 0, -0.444, 0.028, legL);
  const legR = legL.clone();
  legR.position.x = 0.13;

  box(0.53, 0.682, 0.324, colours.shirt, 0, 0.839, 0, model);
  armL.position.set(-0.36, 1.05, 0);
  box(0.21, 0.49, 0.243, colours.shirt, 0, -0.149, 0, armL);
  box(0.192, 0.158, 0.226, colours.skin, 0, -0.439, 0.017, armL);
  const armR = armL.clone();
  armR.position.x = 0.36;

  head.position.set(0, 1.164, 0);
  box(0.66, 0.718, 0.59, colours.skin, 0, 0.351, 0, head);
  for (const side of [-1, 1]) {
    const x = side * 0.133;
    box(0.137, 0.122, 0.028, 0xfff5df, x, 0.417, 0.303, head);
    box(0.083, 0.092, 0.026, colours.eyes, x, 0.413, 0.327, head);
    box(0.033, 0.033, 0.016, 0xffffff, x - 0.016, 0.439, 0.344, head);
    box(0.124, 0.067, 0.027, colours.cheeks, side * 0.238, 0.284, 0.299, head);
  }

  model.add(legL, legR, armL, armR, head);
  model.userData = { legL, legR, armL, armR, head };
  return { model, head };
}

function smile(head: THREE.Group, colour: number, width: number, height: number): void {
  const y = 0.209;
  box(width, height, 0.029, colour, 0, y, 0.303, head);
  // Let the corners overlap the centre, with the front faces stepped in depth.
  for (const side of [-1, 1]) {
    box(0.049, 0.052, 0.027, colour, side * (width / 2 + 0.007), y + 0.027, 0.307, head);
  }
}

export function makeHeroA(): THREE.Group {
  const colours = {
    skin: 0xf4c294, shirt: 0xf8bd39, trousers: 0x3a6e91, shoes: 0x32bca6,
    eyes: 0x553527, cheeks: 0xeb8679, mouth: 0x893e3a,
  };
  const { model, head } = child(colours);
  const auburn = 0x994e30;
  box(0.691, 0.146, 0.627, auburn, -0.004, 0.727, -0.006, head);
  box(0.674, 0.39, 0.152, auburn, 0.002, 0.49, -0.254, head);
  box(0.418, 0.128, 0.135, 0xb86235, -0.096, 0.655, 0.267, head); // swept fringe
  box(0.246, 0.091, 0.106, auburn, 0.158, 0.692, 0.281, head);
  box(0.193, 0.128, 0.037, 0xe49628, 0.078, 0.729, 0.172, model); // coat pocket
  smile(head, colours.mouth, 0.19, 0.058);
  return model;
}

export function makeHeroB(): THREE.Group {
  const colours = {
    skin: 0xa66a4e, shirt: 0xc6a4ef, trousers: 0x654d9e, shoes: 0xffbd76,
    eyes: 0x3d2c33, cheeks: 0xd97f84, mouth: 0x63313b,
  };
  const { model, head } = child(colours);
  const hair = 0x493044;
  box(0.682, 0.162, 0.616, hair, 0, 0.704, -0.014, head);
  box(0.659, 0.375, 0.143, hair, -0.002, 0.479, -0.262, head);
  box(0.255, 0.242, 0.275, 0x51364b, -0.286, 0.714, -0.105, head);
  box(0.231, 0.225, 0.258, 0x51364b, 0.298, 0.699, -0.112, head); // twin puffs
  box(0.364, 0.359, 0.046, colours.trousers, 0, 0.688, 0.169, model); // overalls bib
  for (const side of [-1, 1]) {
    box(0.065, 0.204, 0.035, colours.trousers, side * 0.132, 0.96, 0.168, model);
  }
  smile(head, colours.mouth, 0.202, 0.081);
  box(0.085, 0.025, 0.017, 0xe89892, 0, 0.187, 0.323, head); // tongue
  return model;
}

export function makeHeroC(): THREE.Group {
  const colours = {
    skin: 0xe3aa77, shirt: 0xe66e59, trousers: 0x347b75, shoes: 0xffe3aa,
    eyes: 0x403131, cheeks: 0xe58178, mouth: 0x823d39,
  };
  const { model, head } = child(colours);
  const chestnut = 0x5d3932;
  box(0.701, 0.18, 0.635, chestnut, 0, 0.733, -0.014, head);
  box(0.69, 0.517, 0.186, chestnut, 0.001, 0.405, -0.245, head);
  box(0.123, 0.473, 0.47, chestnut, -0.302, 0.393, 0.025, head);
  box(0.115, 0.429, 0.448, chestnut, 0.304, 0.409, 0.033, head);
  box(0.105, 0.036, 0.032, 0x88e1be, 0.213, 0.682, 0.304, head); // hair clip
  box(0.536, 0.086, 0.337, 0xffdf9b, 0, 0.807, 0.006, model);
  smile(head, colours.mouth, 0.211, 0.049);
  return model;
}

// Dimensions and centres in thousandths of a block. Each layer sinks into its backing.
function brick(parent: THREE.Group, colour: number, w: number, h: number, d: number,
  x: number, y: number, z: number) {
  box(w / 1000, h / 1000, d / 1000, colour, x / 1000, y / 1000, z / 1000, parent);
}

const sides = [-1, 1];
const cream = 0xfff2cd;
const honey = 0xffb429;
const berry = 0xf14b5b;
const lagoon = 0x13b9ac;

function coatedChild(skin: number, top: number, pants: number, boots: number) {
  const model = new THREE.Group();
  const legL = new THREE.Group();
  legL.position.set(-0.13, 0.5, 0);
  brick(legL, pants, 232, 410, 268, 0, -177, 0);
  brick(legL, boots, 254, 162, 354, 0, -395, 29);
  brick(legL, cream, 250, 53, 362, 0, -473.5, 30);
  const legR = legL.clone();
  legR.position.x = 0.13;

  brick(model, top, 556, 605, 376, 0, 785, 0);
  const armL = new THREE.Group();
  armL.position.set(-0.36, 1.05, 0);
  brick(armL, top, 218, 430, 288, 0, -166, 0);
  brick(armL, skin, 199, 176, 256, 0, -436, 15);
  const armR = armL.clone();
  armR.position.x = 0.36;

  const head = new THREE.Group();
  head.position.y = 1.06;
  brick(head, skin, 736, 655, 630, 0, 319, 12);
  model.add(legL, legR, armL, armR, head);
  model.userData = { legL, legR, armL, armR, head };
  return { head, model };
}

function expression(head: THREE.Group, blush: number, laugh = false) {
  const cocoa = 0x462832;
  for (const s of sides) {
    const x = s * 166;
    brick(head, blush, 117, 61, 19, s * 261, 201, 328);
    if (laugh) {
      // Little upside-down U's.
      brick(head, cocoa, 97, 39, 22, x, 325, 330);
      for (const end of sides)
        brick(head, cocoa, 35, 51, 19, x + end * 47, 297, 329);
    } else {
      brick(head, cocoa, 101, 104, 22, x, 306, 330);
      brick(head, 0xffffff, 41, 40, 14, x - 21, 330, 342);
    }
    brick(head, 0x732e37, 46, 50, 21, s * 94, 196, 330);
  }
  brick(head, 0x732e37, 171, laugh ? 115 : 78, 24, 0, laugh ? 153 : 164, 332);
  brick(head, 0xff8580, 104, laugh ? 46 : 32, 14, 0, laugh ? 122 : 144, 345);
}

/** Honey bear raincoat with a teal pouch and matching wellies. */
export function makeHeroD() {
  const { head, model } = coatedChild(0xffc490, honey, 0x35558b, lagoon);
  expression(head, 0xff8071);
  brick(head, honey, 798, 737, 599, 0, 345, -54);
  brick(head, honey, 806, 159, 724, 0, 642, -5);
  for (const s of sides) {
    brick(head, honey, 86, 578, 419, s * 369, 302, 124);
    brick(head, honey, 195, 192, 158, s * 292, 764, 67);
    brick(head, 0xec7936, 105, 100, 34, s * 292, 758, 147);
  }
  brick(head, 0x81432c, 387, 95, 133, -105, 548, 281);
  brick(head, 0xa65932, 161, 122, 91, -201, 523, 310);
  brick(model, lagoon, 587, 101, 427, 0, 1017, 4);
  brick(model, lagoon, 335, 160, 45, 0, 677, 190);
  brick(model, cream, 128, 36, 22, 0, 737, 214);
  return model;
}

/** Strawberry cap, leaf tuft and garden dungarees. */
export function makeHeroE() {
  const denim = 0x3365b2;
  const { head, model } = coatedChild(0xad6241, 0x64e1b2, denim, berry);
  expression(head, 0xf58276, true);
  brick(head, 0x422637, 761, 598, 345, 0, 310, -178);
  for (const s of sides) {
    brick(head, 0x512937, 120, 345, 503, s * 356, 404, 39);
    brick(model, denim, 86, 277, 36, s * 174, 904, 193);
    brick(model, honey, 58, 59, 23, s * 174, 842, 223);
  }
  brick(model, denim, 567, 384, 399, 0, 675, 9);
  brick(head, berry, 788, 191, 707, 0, 641, -6);
  brick(head, 0xff6365, 833, 100, 765, 0, 558, 24);
  brick(head, 0x14875b, 86, 152, 93, -24, 786, -12);
  brick(head, 0x66ca47, 196, 85, 125, 91, 807, 3);
  return model;
}

/** Sky explorer with chunky flying goggles and a trailing scarf. */
export function makeHeroF() {
  const blue = 0x337bdc;
  const { head, model } = coatedChild(0xe99b68, blue, 0x37437a, honey);
  expression(head, 0xff7866);
  brick(head, blue, 783, 694, 523, 0, 357, -90);
  brick(head, blue, 795, 309, 705, 0, 668, -9);
  brick(head, 0x75caff, 604, 86, 594, 0, 816, -18);
  brick(head, 0x243863, 818, 93, 731, 0, 633, -6);
  for (const s of sides) {
    brick(head, blue, 118, 277, 424, s * 377, 373, 38);
    brick(head, honey, 280, 206, 87, s * 164, 630, 362);
    brick(head, 0x156288, 214, 142, 39, s * 164, 631, 399);
    brick(head, 0x8eedff, 91, 39, 14, s * 164 - 36, 661, 421);
  }
  brick(model, berry, 604, 116, 461, 0, 1009, 3);
  brick(model, 0xff6254, 153, 289, 66, 122, 873, 224);
  brick(model, berry, 423, 404, 202, 0, 786, -261);
  return model;
}

export const HERO_IDS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export type HeroId = typeof HERO_IDS[number];

export const HERO_MODELS: Record<HeroId, () => THREE.Group> = {
  A: makeHeroA, B: makeHeroB, C: makeHeroC, D: makeHeroD, E: makeHeroE, F: makeHeroF,
};

/** One draw call for the body and one for each moving part. */
export function makeHeroModel(id: HeroId): THREE.Group {
  const model = HERO_MODELS[id]();
  const { legL, legR, armL, armR, head } = model.userData;
  const pivots: THREE.Group[] = [legL, legR, armL, armR, head];
  mergeStatic(model, pivots);
  for (const pivot of pivots) mergeStatic(pivot, []);
  return model;
}
