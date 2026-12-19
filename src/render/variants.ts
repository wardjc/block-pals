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

export const HERO_IDS = ['A', 'B', 'C'] as const;
export type HeroId = typeof HERO_IDS[number];

export const HERO_MODELS = { A: makeHeroA, B: makeHeroB, C: makeHeroC };

/** One draw call for the body and one for each moving part. */
export function makeHeroModel(id: HeroId): THREE.Group {
  const model = HERO_MODELS[id]();
  const { legL, legR, armL, armR, head } = model.userData;
  const pivots: THREE.Group[] = [legL, legR, armL, armR, head];
  mergeStatic(model, pivots);
  for (const pivot of pivots) mergeStatic(pivot, []);
  return model;
}
