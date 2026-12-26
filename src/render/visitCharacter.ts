import { easeHeading } from '../game/player';
import type { EntityBox } from '../input/entityPick';
import type { Pose } from '../net/protocol';
import { animatePlayerWalk, makeWalkState } from './characters';
import type { GameScene } from './scene';
import { makeHeroModel, type HeroId } from './variants';

export class VisitCharacter {
  private model?: ReturnType<typeof makeHeroModel>;
  private hero?: HeroId;
  private walk = makeWalkState();

  constructor(private readonly scene: GameScene) {}

  draw(pose: Pose, dt: number): void {
    if (!this.model || pose.hero !== this.hero) {
      this.clear();
      this.model = makeHeroModel(pose.hero);
      this.hero = pose.hero;
      this.walk = makeWalkState();
      this.model.position.set(pose.x, pose.y, pose.z);
      this.model.rotation.y = pose.heading;
      this.scene.add(this.model);
    }
    const p = this.model.position;
    const distance = Math.hypot(pose.x - p.x, pose.z - p.z);
    const t = distance > 5 ? 1 : 1 - Math.exp(-12 * dt);
    p.x += (pose.x - p.x) * t;
    p.y += (pose.y - p.y) * t;
    p.z += (pose.z - p.z) * t;
    this.model.rotation.y = easeHeading(this.model.rotation.y, pose.heading, dt * 12);
    animatePlayerWalk(this.model, this.walk, dt, distance > 5 ? 0 : distance * t);
  }

  box(): EntityBox | null {
    if (!this.model) return null;
    const { x, y, z } = this.model.position;
    return { id: 0, type: 'wizard', min: [x - 0.35, y, z - 0.35], max: [x + 0.35, y + 1.8, z + 0.35] };
  }

  clear(): void {
    this.model?.removeFromParent();
    this.model = undefined;
  }
}
