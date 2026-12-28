/** STAND-IN: recoloured Pips, to be replaced whole by the real models. */
import * as THREE from 'three';
import { makePalModel } from './characters';

export const COMPANION_IDS = ['pip', 'puppy', 'kitten', 'bunny', 'dino'] as const;
export type CompanionId = (typeof COMPANION_IDS)[number];

const COATS: Record<Exclude<CompanionId, 'pip'>, number> = { puppy: 0xb9824f, kitten: 0x9a9aa8, bunny: 0xf4e4d4, dino: 0x6cbf5a };

export function makeCompanionModel(id: CompanionId): THREE.Group {
  const model = makePalModel();
  if (id === 'pip') return model;
  model.traverse(part => {
    const mesh = part as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
    if (mesh.material?.color.getHex() !== 0xf27a1a) return;
    mesh.material = mesh.material.clone();
    mesh.material.color.setHex(COATS[id]);
  });
  return model;
}
