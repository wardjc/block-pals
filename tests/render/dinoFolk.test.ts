import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { makeDinoFolk } from '../../src/render/dinoFolk';
import { DINO_PARTS } from '../../src/render/dinos';
import { idleVillager } from '../../src/render/characters';

describe.each(['mossy', 'dot', 'biscuit', 'nan'] as const)('%s', id => {
  it('stays under 2,000 triangles and within the dinosaur draw budget', () => {
    let triangles = 0, draws = 0;
    makeDinoFolk(id).traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      draws += Array.isArray(part.material) ? part.geometry.groups.length : 1;
      triangles += (part.geometry.index?.count ?? part.geometry.attributes.position.count) / 3;
    });
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThan(2000);
    expect(draws).toBeLessThanOrEqual(DINO_PARTS.length);
  });

  it('exposes independent villager pivots', () => {
    const model = makeDinoFolk(id);
    const other = makeDinoFolk(id);
    const parts = ['body', 'head', 'armL', 'armR'];
    if (id === 'mossy' || id === 'dot') parts.push('hat');
    for (const name of parts) {
      expect(model.userData[name]).toBeInstanceOf(THREE.Object3D);
      expect(model.userData[name]).toBe(model.getObjectByName(name));
      expect(model.userData[name]).not.toBe(other.userData[name]);
    }
    expect(model.userData.phase).toBeTypeOf('number');
    idleVillager(model, 1);
    expect(model.userData.head.rotation.z).not.toBe(0);
  });

  it('stands on the ground at villager scale', () => {
    const bounds = new THREE.Box3().setFromObject(makeDinoFolk(id), true);
    expect(bounds.min.y).toBeCloseTo(0, 6);
    expect(bounds.max.y).toBeGreaterThan(1.6);
    expect(bounds.max.y).toBeLessThan(2.1);
  });
});
