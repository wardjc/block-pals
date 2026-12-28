import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { FossilIsle } from '../../src/core/fossilIsle';
import { fossilView } from '../../src/render/fossilView';

const isle: FossilIsle = {
  centre: [50, 20, 50], radius: 8,
  home: { groundY: 19, greetRect: { x0: 48, z0: 48, x1: 52, z1: 52 }, facing: 'south', door: [50, 20, 51], stand: [50, 20, 50] },
  wizardSpot: [50, 20, 50],
  skeletons: [46, 50, 54].map(x => ({ cell: [x, 20, 54], facing: 'south' })) as FossilIsle['skeletons'],
  bridge: { to: 'town', cells: [], join: [] },
};

describe('the fossil island displays', () => {
  it('creates nothing when there is no fossil island', () => {
    const scene = new THREE.Scene();
    expect(fossilView(scene, null, 9)).toBeNull();
    expect(scene.children).toHaveLength(0);
  });

  it('shows saved bones, adds them in order, and culls and disposes the displays', () => {
    const scene = new THREE.Scene();
    const view = fossilView(scene, isle, 5)!;
    const stands = scene.children.filter(object => object !== view.group);
    expect(view.group.position.toArray()).toEqual([50.5, 20, 50.5]);
    expect(stands.map(stand => stand.children[0].name)).toEqual(['stand', 'stand', 'stand']);
    expect(view.visibleBones()).toEqual([5, 0, 0]);
    view.setBones(7);
    expect(view.visibleBones()).toEqual([6, 1, 0]);
    view.setBones(18);
    expect(view.visibleBones()).toEqual([6, 6, 6]);

    let triangles = 0;
    scene.traverse(part => {
      if (part instanceof THREE.Mesh) triangles += (part.geometry.index?.count ?? part.geometry.attributes.position.count) / 3;
    });
    expect(triangles).toBeLessThan(7500);
    view.update(0.016, view.group.position, new THREE.Vector3(0, 20, 0));
    expect(scene.children.every(object => !object.visible)).toBe(true);
    view.update(0.016, view.group.position, new THREE.Vector3(50, 20, 50));
    expect(scene.children.every(object => object.visible)).toBe(true);
    const dispose = vi.spyOn((stands[0].children[0] as THREE.Mesh).geometry, 'dispose');
    view.dispose();
    expect(scene.children).toHaveLength(0);
    expect(dispose).toHaveBeenCalledOnce();
  });
});
