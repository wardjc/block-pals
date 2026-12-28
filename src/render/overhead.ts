import * as THREE from 'three';
import type { HouseInfo } from '../core/houses';
import { emblemPlacement } from './emblem';

/** Small flat pictures in the world: hearts and a wave over a villager, and the heart by a best friend's door. */
function heartPath(c: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  c.beginPath();
  c.moveTo(x, y + s * 0.42);
  c.bezierCurveTo(x - s * 0.72, y - s * 0.06, x - s * 0.42, y - s * 0.6, x, y - s * 0.22);
  c.bezierCurveTo(x + s * 0.42, y - s * 0.6, x + s * 0.72, y - s * 0.06, x, y + s * 0.42);
  c.closePath();
}

function texture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  if (c) draw(c);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function heart(c: CanvasRenderingContext2D, x: number, y: number, s: number, full: boolean): void {
  heartPath(c, x, y, s);
  c.fillStyle = full ? '#f2486a' : '#e6e0d2';
  c.fill();
  c.lineWidth = s * 0.08;
  c.strokeStyle = '#ffffff';
  c.stroke();
}

function pill(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.fillStyle = 'rgba(66, 55, 74, 0.55)';
  c.beginPath();
  c.roundRect(2, 2, w - 4, h - 4, h / 2 - 2);
  c.fill();
}

const sprite = (map: THREE.Texture, width: number, height: number): THREE.Sprite => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true }));
  s.scale.set(width, height, 1);
  s.renderOrder = 5;
  return s;
};

/** Over a villager's head: five hearts (some filled), or a waving hand. One sprite each, shown for a while. */
export class Overhead {
  private readonly sprites = new Map<string, { sprite: THREE.Sprite; left: number; at: { x: number; y: number; z: number } }>();

  constructor(private readonly scene: THREE.Object3D) {}

  hearts(key: string, n: number, at: { x: number; y: number; z: number }, seconds = 4): void {
    this.show(key, at, seconds, sprite(texture(320, 72, c => {
      pill(c, 320, 72);
      for (let i = 0; i < 5; i++) heart(c, 44 + i * 58, 37, 50, i < n);
    }), 2, 0.45));
  }

  wave(key: string, at: { x: number; y: number; z: number }, seconds = 2.5): void {
    this.show(key, at, seconds, sprite(texture(128, 128, c => {
      c.font = '92px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('👋', 64, 70);
    }), 0.7, 0.7));
  }

  private show(key: string, at: { x: number; y: number; z: number }, seconds: number, s: THREE.Sprite): void {
    this.drop(key);
    this.sprites.set(key, { sprite: s, left: seconds, at });
    this.scene.add(s);
  }

  private drop(key: string): void {
    const old = this.sprites.get(key);
    if (!old) return;
    old.sprite.removeFromParent();
    old.sprite.material.map?.dispose();
    old.sprite.material.dispose();
    this.sprites.delete(key);
  }

  get shown(): string[] { return [...this.sprites.keys()]; }

  /** `at` is followed, so the picture stays with someone who is walking. */
  update(dt: number): void {
    for (const [key, s] of this.sprites) {
      s.sprite.position.set(s.at.x, s.at.y + 2.45 + (key.endsWith('wave') ? 0.45 : 0), s.at.z);
      if ((s.left -= dt) <= 0) this.drop(key);
    }
  }
}

/** The heart beside a best friend's door sign. */
export function makeDoorHeart(house: HouseInfo): THREE.Mesh {
  const map = texture(128, 128, c => heart(c, 64, 66, 112, true));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.1 }));
  const p = emblemPlacement(house);
  // Along the wall from the sign, facing out.
  mesh.position.set(p.x + Math.abs(p.nz) * 1.15, p.y, p.z + Math.abs(p.nx) * 1.15);
  mesh.rotation.y = Math.atan2(p.nx, p.nz);
  return mesh;
}
