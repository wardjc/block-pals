import * as THREE from 'three';
import { makeCompanionModel } from './companions';

/** Granny Willow's cat: the kitten companion's model with a scarf-coloured collar. Drawn, never a block. */
export function makeCatModel(): THREE.Group {
  const cat = makeCompanionModel('kitten');
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.13, 0.5), new THREE.MeshLambertMaterial({ color: 0xe5484d }));
  collar.position.set(0, 0.57, 0.37);
  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.06), new THREE.MeshLambertMaterial({ color: 0xffd23f }));
  tag.position.set(0, 0.55, 0.59);
  cat.add(collar, tag);
  return cat;
}
