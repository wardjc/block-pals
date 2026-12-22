import * as THREE from 'three';
import type { Dino } from '../game/dinos';
import type { AnimalBox } from '../input/entityPick';
import { ANIMAL_VIEW_RANGE } from './animals';
import { animateDino, makeDino } from './dinos';

/** Draws the dinosaurs. Every model is made here, at once, behind the loading picture: none is built mid-play. */
export class DinoView {
  private readonly models: Array<{ id: number; group: THREE.Group; half: number; height: number }>;
  private readonly v = new THREE.Vector3();

  constructor(scene: THREE.Scene, dinos: readonly Dino[]) {
    this.models = dinos.map(d => {
      const group = makeDino(d.kind, d.variant);
      const size = new THREE.Box3().setFromObject(group).getSize(this.v);
      scene.add(group);
      return { id: d.id, group, half: Math.max(size.x, size.z) / 2, height: size.y };
    });
  }

  sync(dinos: readonly Dino[], camera: { x: number; z: number }, seconds: number): void {
    dinos.forEach((d, i) => {
      const { group } = this.models[i];
      group.visible = Math.hypot(d.x - camera.x, d.z - camera.z) < ANIMAL_VIEW_RANGE;
      if (!group.visible) return;
      group.position.set(d.x, d.y, d.z);
      group.rotation.y = d.heading;
      animateDino(group, seconds + d.id * 2.3, d.state); // its own offset, so they never blink and nod together
    });
  }

  /** World boxes of the shown dinosaurs for the tap ray, as AnimalView.boxes. */
  boxes(): AnimalBox[] {
    return this.models.filter(m => m.group.visible).map(({ id, group: { position: p }, half, height }) => (
      { id, min: [p.x - half, p.y, p.z - half], max: [p.x + half, p.y + height, p.z + half] }));
  }
}
