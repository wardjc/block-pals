import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { VILLAGERS } from '../../src/content/villagers';
import { followStroller, makeVillagerModel } from '../../src/render/characters';

const legsOf = (g: THREE.Group): number[] | undefined => (g.userData.legs as THREE.Mesh | null)?.morphTargetInfluences;

describe('a strolling villager model', () => {
  it('swings its legs only while really walking; a skirt has none', () => {
    for (const v of VILLAGERS) {
      const model = makeVillagerModel(v.id);
      const at = { x: 3, y: 6, z: 4, heading: 0, moved: 0 };
      followStroller(model, at, 0.05);
      expect(model.position.toArray()).toEqual([3, 6, 4]);
      if (v.id === 'willow') { expect(legsOf(model)).toBeUndefined(); continue; }
      expect(legsOf(model)).toEqual([0, 0]);
      let most = 0;
      for (let i = 0; i < 40; i++) {
        followStroller(model, { ...at, moved: 0.06 }, 0.05);
        most = Math.max(most, ...legsOf(model)!);
      }
      expect(most).toBeGreaterThan(0.6);
      for (let i = 0; i < 80; i++) followStroller(model, at, 0.05);
      expect(Math.max(...legsOf(model)!)).toBeLessThan(0.01);
    }
  });
});
