import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { generateSky } from '../../src/core/sky';
import { World } from '../../src/core/world';
import { generateWorld } from '../../src/core/worldgen';
import { pickEntityAlongRay } from '../../src/input/entityPick';
import { resolveHold, resolveTap } from '../../src/input/tap';
import { ARCH_REACH_X, ARCH_REACH_Z, STAR_COLOURS, STAR_SPOTS, SkyArch, UNLIT_STAR, archFits, archFront, archSpot, archView, homeArchPlace, skyArchSpot } from '../../src/render/skyArch';

const home = generateWorld(2026);
const place = homeArchPlace(home.tower, home.towerPad, home.towerRoute);

function flat(): World {
  const w = new World(40, 20, 40);
  for (let x = 0; x < 40; x++) for (let z = 0; z < 40; z++) w.set(x, 0, z, BlockId.Grass);
  return w;
}
const at = (want: [number, number, number]) => ({ want, avoid: [], radius: 12, rise: 3 });

describe('where the arch stands', () => {
  it('at home: beside the tower on the hilltop, off the path and the doorway', () => {
    const spot = archSpot(home.world, place)!;
    expect(spot).not.toBeNull();
    const t = home.tower;
    expect(spot[1]).toBe(t.groundY + 1);
    expect(Math.hypot(spot[0] - t.doorFront[0], spot[2] - t.doorFront[2])).toBeLessThan(9);
    const inside = (x: number, z: number, pad = 0): boolean => Math.abs(x - spot[0]) <= ARCH_REACH_X + pad && Math.abs(z - spot[2]) <= ARCH_REACH_Z + pad;
    for (const [x, , z] of home.towerRoute) expect(inside(x, z, 1)).toBe(false); // the path is three wide
    for (const [x, , z] of [t.doorFront, t.doorInside, ...t.doorCells]) expect(inside(x, z)).toBe(false);
  });
  it('moves aside for what he builds or digs, and changes no block', () => {
    const { world } = generateWorld(2026);
    const first = archSpot(world, place)!;
    world.set(first[0] + 1, first[1] + 5, first[2], BlockId.Planks); // even high up in its arc
    const second = archSpot(world, place)!;
    expect(second).not.toEqual(first);
    expect(archFits(world, second)).toBe(true);
    world.set(second[0], second[1] - 1, second[2], BlockId.Air); // a hole under it
    expect(archSpot(world, place)).not.toEqual(second);
    world.markClean();
    archSpot(world, place);
    expect(world.isDirty()).toBe(false);
  });
  it('gives up at home only when there is no room at all', () => {
    const w = flat();
    expect(archSpot(w, at([20, 1, 20]))).toEqual([20, 1, 20]);
    for (let x = 0; x < 40; x += 3) for (let z = 0; z < 40; z += 3) w.set(x, 1, z, BlockId.Planks);
    expect(archSpot(w, at([20, 1, 20]))).toBeNull();
  });
  it('in the sky there is always one, wherever he builds', () => {
    for (const seed of [1, 2026, 560]) {
      const { world, sky, spawn } = generateSky(seed);
      expect(skyArchSpot(world, sky.arch)).toEqual(sky.arch);
      expect(Math.hypot(sky.arch[0] - spawn.x, sky.arch[2] - spawn.z)).toBeGreaterThan(3); // he does not arrive inside it
      for (let x = 40; x < 90; x += 2) for (let z = 40; z < 90; z += 2) world.set(x, world.topSolidY(x, z) + 1, z, BlockId.Planks);
      expect(archFits(world, skyArchSpot(world, sky.arch))).toBe(true);
    }
  });
  it('he walks to its nearer side, or the other when that one is blocked', () => {
    const w = flat();
    expect(archFront(w, [20, 1, 20], { x: 20, z: 5 })).toEqual([20, 1, 19]);
    expect(archFront(w, [20, 1, 20], { x: 20, z: 35 })).toEqual([20, 1, 21]);
    w.set(20, 1, 19, BlockId.Planks);
    expect(archFront(w, [20, 1, 20], { x: 20, z: 5 })).toEqual([20, 1, 21]);
  });
});

describe('the arch picture', () => {
  const arch = new SkyArch(new THREE.Scene());
  arch.place([20, 1, 20]);
  const colour = (s: number): THREE.Color => {
    const a = (arch.group.children[1] as THREE.Mesh).geometry.getAttribute('color');
    const sum = new THREE.Color(0, 0, 0);
    const n = a.count / 8;
    for (let i = s * n; i < (s + 1) * n; i++) sum.add(new THREE.Color(a.getX(i), a.getY(i), a.getZ(i)));
    return sum.multiplyScalar(1 / n);
  };
  const hue = (c: THREE.Color): number => c.getHSL({ h: 0, s: 0, l: 0 }).h;

  it('is about 5 wide and 6 tall, inside the cells it checked, cheap to draw', () => {
    const size = new THREE.Box3().setFromObject(arch.group.children[0]).getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(4.7); expect(size.x).toBeLessThan(5.7);
    expect(size.y).toBeGreaterThan(5.7); expect(size.y).toBeLessThan(6.5);
    expect(size.z).toBeLessThan(3);
    expect(arch.stats().meshes).toBeLessThanOrEqual(4);
    expect(arch.stats().triangles).toBeLessThan(3000);
    expect(STAR_SPOTS).toHaveLength(8);
  });
  it('each star takes its own colour when won and is pale when not; all eight fill it', () => {
    const won = [true, false, true, false, false, true, false, false];
    arch.setStars(won);
    won.forEach((w, i) => {
      const want = new THREE.Color(w ? STAR_COLOURS[i] : UNLIT_STAR);
      expect(Math.abs(hue(colour(i)) - hue(want)), `star ${i}`).toBeLessThan(0.05);
    });
    expect(arch.open).toBe(false);
    arch.setStars(Array(8).fill(true));
    expect(arch.open).toBe(true);
    arch.setStars(Array(8).fill(true), false); // won, but the sky cannot be saved on this device
    expect(arch.open).toBe(false);
  });
  it('the shimmer never flashes', () => {
    arch.setStars(Array(8).fill(true));
    const m = (arch.group.children[2] as THREE.Mesh).material as THREE.MeshBasicMaterial;
    let last = NaN;
    for (let t = 0; t < 10; t += 0.05) {
      arch.update(t);
      if (!Number.isNaN(last)) expect(Math.abs(m.opacity - last)).toBeLessThan(0.02);
      last = m.opacity;
    }
  });
  it('never blocks the view: gone with the camera inside, see-through when he is behind it', () => {
    const foot = { x: 0, y: 1, z: 0 };
    expect(archView({ x: 0, y: 3, z: 0.2 }, { x: 0, y: 1, z: 6 }, foot)).toBe('hidden');
    expect(archView({ x: 2, y: 4, z: -4 }, { x: 2, y: 1, z: 4 }, foot)).toBe('clear');
    expect(archView({ x: 0, y: 5, z: 10 }, { x: 0, y: 1, z: 4 }, foot)).toBe('solid');
    expect(archView({ x: 0, y: 5, z: 9 }, { x: 0, y: 1, z: 1.5 }, foot)).toBe('solid'); // standing right in front of it
  });
});

describe('tapping the arch', () => {
  const w = flat();
  const arch = new SkyArch(new THREE.Scene());
  arch.place([20, 1, 20]);
  const look = (x: number, y: number) => pickEntityAlongRay({ x, y, z: 10 }, { x: 0, y: 0, z: 1 }, arch.boxes(), null);
  it('only its own shape counts: its side, not the ground, the air or the doorway of an unlit one', () => {
    arch.setStars([]);
    expect(look(22.5, 2)).toEqual({ type: 'arch', id: 0 });
    expect(look(20.5, 2)).toBeNull(); // through the open doorway
    expect(look(23.4, 2)).toBeNull(); // just beside it: no padding
    expect(look(20.5, 7.5)).toBeNull();
    arch.setStars(Array(8).fill(true));
    expect(look(20.5, 2)).toEqual({ type: 'arch', id: 0 });
  });
  it('a block in front of it hides it', () => {
    expect(pickEntityAlongRay({ x: 22.5, y: 2, z: 10 }, { x: 0, y: 0, z: 1 }, arch.boxes(), 5)).toBeNull();
  });
  it('a tap on it uses it whatever he holds, and a hold on it never digs', () => {
    const hit = { cell: [20, 0, 24] as [number, number, number], normal: [0, 1, 0] as [number, number, number] };
    expect(resolveTap(hit, BlockId.Planks, [20, 1, 22], w, [], { archHit: true })).toEqual({ kind: 'arch' });
    expect(resolveTap(hit, BlockId.Planks, [20, 1, 22], w, [], { archHit: false })).toEqual({ kind: 'place', cell: [20, 1, 24] });
    expect(resolveHold(hit, [20, 1, 22], w, [], true)).toEqual({ kind: 'none' });
  });
});
