import { afterAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  animateDino, DINO_KINDS, DINO_LEGS, DINO_MAX_HEIGHT, DINO_MAX_TRIANGLES, DINO_PARTS, DINO_VARIANTS, disposeDinoGeometry, makeDino,
  type DinoState,
} from '../../src/render/dinos';

const meshes = (g: THREE.Object3D): THREE.Mesh[] => {
  const out: THREE.Mesh[] = [];
  g.traverse(o => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); });
  return out;
};
/** Exact bounds, from every vertex. */
const bounds = (o: THREE.Object3D): THREE.Box3 => {
  o.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(o, true);
};
const part = (g: THREE.Group, name: string): THREE.Mesh => g.getObjectByName(name) as THREE.Mesh;
const each = (run: (kind: typeof DINO_KINDS[number], variant: number) => void): void => {
  for (const kind of DINO_KINDS) for (let v = 0; v < DINO_VARIANTS; v++) run(kind, v);
};

afterAll(disposeDinoGeometry);

describe('dinosaur models', () => {
  it('stand on y = 0, are no taller than 1.8 and have the face in front', () => {
    each((kind, v) => {
      const g = makeDino(kind, v);
      const box = bounds(g);
      expect(box.min.y, kind).toBeCloseTo(0, 5);
      expect(box.max.y, kind).toBeGreaterThan(1);
      expect(box.max.y, kind).toBeLessThanOrEqual(DINO_MAX_HEIGHT);
      expect(bounds(part(g, 'eyes')).min.z).toBeGreaterThan(0.4);
      expect(bounds(part(g, 'tail')).max.z).toBeLessThan(0);
      for (const leg of DINO_LEGS) expect(bounds(part(g, leg)).min.y).toBeCloseTo(0, 5);
    });
  });

  it('are one mesh per named part, with one material between them all and at most 2,000 triangles', () => {
    const materials = new Set<unknown>();
    each((kind, v) => {
      const all = meshes(makeDino(kind, v));
      expect(all.map(m => m.name).sort()).toEqual([...DINO_PARTS].sort());
      expect(all).toHaveLength(8);
      for (const m of all) materials.add(m.material);
      expect(all.reduce((n, m) => n + m.geometry.index!.count / 3, 0), kind).toBeLessThanOrEqual(2000);
    });
    expect(DINO_MAX_TRIANGLES).toBe(2000);
    expect(materials.size).toBe(1);
  });

  it('come in three different coats per kind; other numbers wrap round and geometry is shared', () => {
    for (const kind of DINO_KINDS) {
      const coats = [0, 1, 2].map(v => part(makeDino(kind, v), 'body').geometry.attributes.color.array.slice(0, 3).join());
      expect(new Set(coats).size, kind).toBe(3);
      expect(part(makeDino(kind, 4), 'body').geometry).toBe(part(makeDino(kind, 1), 'body').geometry);
    }
  });
});

describe('dinosaur animation', () => {
  it('never sinks a foot, walking, happy, idle or changing between them', () => {
    const states: DinoState[] = ['idle', 'walk', 'happy', 'walk', 'idle', 'happy'];
    for (const kind of DINO_KINDS) {
      const g = makeDino(kind, 0);
      for (let i = 0; i < 360; i++) {
        animateDino(g, i / 30, states[Math.floor(i / 60)]);
        for (const leg of DINO_LEGS) expect(bounds(part(g, leg)).min.y, `${kind} ${i}`).toBeGreaterThan(-1e-6);
      }
    }
  });

  it('swings the legs, sways the tail, nods and blinks, and leaves the group itself alone', () => {
    const g = makeDino('longneck', 0);
    g.position.set(3, 7, -2);
    g.rotation.y = 1;
    let leg = 0, tail = 0, head = 0, eyes = 1;
    for (let i = 0; i < 300; i++) {
      animateDino(g, i / 60, 'walk');
      leg = Math.max(leg, Math.abs(part(g, 'legFL').rotation.x));
      tail = Math.max(tail, Math.abs(part(g, 'tail').rotation.y));
      head = Math.max(head, Math.abs(part(g, 'head').rotation.x));
      eyes = Math.min(eyes, part(g, 'eyes').scale.y);
    }
    expect(leg).toBeGreaterThan(0.3);
    expect(tail).toBeGreaterThan(0.1);
    expect(head).toBeGreaterThan(0.02);
    expect(eyes).toBeLessThan(0.3);
    expect(g.position.toArray()).toEqual([3, 7, -2]);
    expect(g.rotation.y).toBe(1);
  });

  it('is safe after the geometry is disposed and on a group that is not a dinosaur', () => {
    const g = makeDino('plateback', 2);
    disposeDinoGeometry();
    expect(() => animateDino(g, 1, 'happy')).not.toThrow();
    expect(() => animateDino(new THREE.Group(), 1, 'idle')).not.toThrow();
    expect(meshes(makeDino('plateback', 2))).toHaveLength(8);
  });
});
