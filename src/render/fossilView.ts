import * as THREE from 'three';
import { skeletonBones } from '../core/dino';
import type { FossilIsle } from '../core/fossilIsle';
import type { AnimalBox } from '../input/entityPick';
import { renderPortraits } from './heroPortraits';
import { makeProfessorFossil } from './professorFossil';
import { makeSkeleton } from './skeletons';

const VIEW_RANGE = 36;
const facingYaw = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 };
const kinds = ['threeHorn', 'plateBack', 'longNeck'] as const;

function place(group: THREE.Group, [x, y, z]: FossilIsle['wizardSpot'], yaw: number): void {
  group.position.set(x + 0.5, y, z + 0.5);
  group.rotation.y = yaw;
}

export function fossilView(scene: THREE.Scene, isle: FossilIsle | null, bones: number): FossilView | null {
  return isle ? new FossilView(scene, isle, bones) : null;
}

class FossilView {
  readonly group = makeProfessorFossil();
  private readonly stands: ReturnType<typeof makeSkeleton>[];
  private readonly v = new THREE.Vector3();
  private readonly hitBox: AnimalBox;
  private readonly ground: number;
  private readonly yaw: number;
  private hop = 0;
  private hopHeight = 0;
  private disposed = false;

  constructor(private readonly scene: THREE.Scene, isle: FossilIsle, bones: number) {
    const [x, y, z] = isle.wizardSpot;
    this.ground = y;
    this.yaw = facingYaw[isle.home.facing];
    place(this.group, isle.wizardSpot, this.yaw);
    this.hitBox = { id: -1, min: [x + 0.1, y, z + 0.1], max: [x + 0.9, y + 1.85, z + 0.9] };
    this.stands = isle.skeletons.map(({ cell, facing }, i) => {
      const model = makeSkeleton(kinds[i]);
      place(model.group, cell, facingYaw[facing] + Math.PI / 2);
      scene.add(model.group);
      return model;
    });
    scene.add(this.group);
    this.setBones(bones);
  }

  setBones(total: number): void {
    const counts = skeletonBones(total);
    this.stands.forEach(({ bones }, i) => bones.forEach((bone, j) => { bone.visible = j < counts[i]; }));
  }

  visibleBones(): number[] {
    return this.stands.map(({ bones }) => bones.filter(bone => bone.visible).length);
  }

  celebrate(complete = false): void {
    this.hop = 0.7;
    this.hopHeight = complete ? 0.37 : 0.22;
  }

  update(dt: number, player: { x: number; z: number }, camera: THREE.Vector3): void {
    if (this.disposed) return;
    for (let i = 0; i < this.stands.length; i++) {
      const { group } = this.stands[i];
      group.visible = group.position.distanceToSquared(camera) <= VIEW_RANGE ** 2;
    }
    const pos = this.group.position;
    this.group.visible = pos.distanceToSquared(camera) <= VIEW_RANGE ** 2;
    if (!this.group.visible) return;
    const dx = player.x - pos.x, dz = player.z - pos.z;
    const dist = dx * dx + dz * dz;
    this.group.rotation.y = dist > 0.04 && dist < 36 ? Math.atan2(dx, dz) : this.yaw;
    this.hop = Math.max(0, this.hop - dt);
    pos.y = this.ground + Math.sin(this.hop / 0.7 * Math.PI) * this.hopHeight;
  }

  box(): AnimalBox { return this.hitBox; }

  screenCentre(camera: THREE.Camera, rect: DOMRect): { sx: number; sy: number; sz: number } {
    camera.updateMatrixWorld();
    this.v.copy(this.group.position);
    this.v.y += 1.2;
    this.v.project(camera);
    return { sx: rect.left + (this.v.x + 1) * rect.width / 2, sy: rect.top + (1 - this.v.y) * rect.height / 2, sz: this.v.z };
  }

  portrait(renderer: THREE.WebGLRenderer): string {
    return renderPortraits(renderer, [['fossil', () => {
      const model = this.group.clone();
      model.position.set(0, 0, 0);
      model.rotation.y = 0;
      model.visible = true;
      return model;
    }]], 96, 144).get('fossil')!;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const group of [this.group, ...this.stands.map(stand => stand.group)]) {
      this.scene.remove(group);
      group.visible = false;
      group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    }
  }
}
