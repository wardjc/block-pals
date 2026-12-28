import * as THREE from 'three';
import { BLOCKS, BlockId } from '../core/blocks';
import { SHALLOW, type Streams, type WetCell } from '../core/flow';
import type { World } from '../core/world';

/**
 * All the flowing water as one mesh (one extra draw call, none when there is no water): a shallow
 * sheet on the level, a ribbon where it falls, white drops where it lands and a little
 * fountain on each spring. It is unlit, so it stays clear and bright everywhere, caves included.
 */

/** How a vertex moves: not at all, a gentle swell, a hopping drop, or falling stripes. */
const STILL = 0, SWELL = 1, DROP = 2, FALL = 3;

const SURFACE = new THREE.Color(0x4cc3f7);
const EDGE = new THREE.Color(0x2f9fe0);
const FALLING = new THREE.Color(0x7ad2fb);
const MOUND = new THREE.Color(0xa9e6ff);
const WHITE = new THREE.Color(0xffffff);
const RIBBON = 0.26; // the falling ribbon's half width

type P = [number, number, number];

/** Growing typed arrays, kept between builds: a big waterfall is rebuilt whenever he digs beside it. */
class Sheets {
  positions = new Float32Array(12 * 1024);
  colors = new Float32Array(12 * 1024);
  moves = new Float32Array(4 * 1024);
  quads = 0;

  private grow(): void {
    const wider = (a: Float32Array): Float32Array<ArrayBuffer> => { const b = new Float32Array(a.length * 2); b.set(a); return b; };
    this.positions = wider(this.positions);
    this.colors = wider(this.colors);
    this.moves = wider(this.moves);
  }

  quad(a: P, b: P, c: P, d: P, colour: THREE.Color, move: number | readonly number[]): void {
    if ((this.quads + 1) * 4 > this.moves.length) this.grow();
    const { positions, colors, moves } = this;
    const r = colour.r, g = colour.g, bl = colour.b;
    for (let i = 0, v = this.quads * 4; i < 4; i++, v++) {
      const p = i === 0 ? a : i === 1 ? b : i === 2 ? c : d;
      const k = v * 3;
      positions[k] = p[0]; positions[k + 1] = p[1]; positions[k + 2] = p[2];
      colors[k] = r; colors[k + 1] = g; colors[k + 2] = bl;
      moves[v] = typeof move === 'number' ? move : move[i];
    }
    this.quads++;
  }

  /** Four walls around the square (x0, z0)-(x1, z1) from y0 up to y1. */
  walls(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, colour: THREE.Color, move: number): void {
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], colour, move);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], colour, move);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], colour, move);
    this.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], colour, move);
  }

  flat(x0: number, z0: number, x1: number, z1: number, y: number, colour: THREE.Color, move: number): void {
    this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], colour, move);
  }

  drop(x: number, y: number, z: number, size = 0.06): void {
    this.quad([x - size, y, z], [x, y - size, z], [x + size, y, z], [x, y + size, z], WHITE, DROP);
    this.quad([x, y, z - size], [x, y - size, z], [x, y, z + size], [x, y + size, z], WHITE, DROP);
  }
}

const SIDES: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function cellSheets(s: Sheets, world: World, streams: Streams, c: WetCell): void {
  const { x, y, z } = c;
  const ribbon = (y0: number, y1: number): void => {
    s.walls(x + 0.5 - RIBBON, z + 0.5 - RIBBON, x + 0.5 + RIBBON, z + 0.5 + RIBBON, y0, y1, FALLING, FALL);
  };
  if (c.falling && c.fed) {
    ribbon(y, y + 1);
    return;
  }
  const top = y + SHALLOW;
  s.flat(x, z, x + 1, z + 1, top, SURFACE, SWELL);
  // The sheet's rim, only where no water or block carries on beside it.
  for (const [dx, dz] of SIDES) {
    const next = streams.at(x + dx, y, z + dz);
    if ((next && !(next.falling && next.fed)) || BLOCKS[world.get(x + dx, y, z + dz)].solid) continue;
    const x0 = x + (dx === 1 ? 1 : 0), z0 = z + (dz === 1 ? 1 : 0);
    const x1 = x0 + (dx === 0 ? 1 : 0), z1 = z0 + (dz === 0 ? 1 : 0);
    s.quad([x0, y, z0], [x1, y, z1], [x1, top, z1], [x0, top, z0], EDGE, [STILL, STILL, SWELL, SWELL]);
  }
  if (world.get(x, y, z) === BlockId.Spring) {
    // A little fountain, so the place to scoop is plain to see: a foamy step, a jet, a white cap and hopping drops.
    s.walls(x + 0.22, z + 0.22, x + 0.78, z + 0.78, top, y + 0.38, MOUND, SWELL);
    s.flat(x + 0.22, z + 0.22, x + 0.78, z + 0.78, y + 0.38, MOUND, SWELL);
    s.walls(x + 0.38, z + 0.38, x + 0.62, z + 0.62, y + 0.38, y + 0.68, FALLING, FALL);
    s.flat(x + 0.33, z + 0.33, x + 0.67, z + 0.67, y + 0.7, WHITE, SWELL);
    for (const [dx, dz] of [[0.5, 0.5], [0.24, 0.62], [0.76, 0.38], [0.36, 0.22], [0.66, 0.8]]) s.drop(x + dx, y + 0.76, z + dz, 0.08);
    if (c.falling) ribbon(y, y + SHALLOW);
  } else if (c.fed) {
    ribbon(top, y + 1);
    for (const [dx, dz] of [[0.16, 0.3], [0.8, 0.2], [0.72, 0.82], [0.24, 0.76], [0.5, 0.12]]) s.drop(x + dx, top + 0.08, z + dz);
  }
}

const sheets = new Sheets();

export function buildWaterGeometry(world: World, streams: Streams): { positions: Float32Array; colors: Float32Array; moves: Float32Array; indices: Uint32Array } {
  sheets.quads = 0;
  for (const c of streams.cells()) cellSheets(sheets, world, streams, c);
  const n = sheets.quads;
  const indices = new Uint32Array(n * 6);
  for (let q = 0, i = 0, v = 0; q < n; q++, v += 4) {
    indices[i++] = v; indices[i++] = v + 1; indices[i++] = v + 2;
    indices[i++] = v; indices[i++] = v + 2; indices[i++] = v + 3;
  }
  return { positions: sheets.positions.slice(0, n * 12), colors: sheets.colors.slice(0, n * 12), moves: sheets.moves.slice(0, n * 4), indices };
}

export class WaterView {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly time = { value: 0 };
  private drawn = -1;

  /** `patch` lets the scene give the water the same haze as the land. */
  constructor(private readonly world: World, private readonly streams: Streams, patch?: (shader: THREE.WebGLProgramParametersWithUniforms) => void) {
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.74, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    });
    material.onBeforeCompile = shader => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'uniform float uTime;\nattribute float aMove;\nvarying float vMove;\nvarying vec3 vAt;\nvoid main() {')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  vMove = aMove;
  if (aMove > 0.5 && aMove < 1.5) transformed.y += sin(uTime * 2.0 + position.x * 1.7 + position.z * 1.3) * 0.02;
  if (aMove > 1.5 && aMove < 2.5) transformed.y += abs(sin(uTime * 3.0 + floor(position.x * 7.0) + floor(position.z * 5.0))) * 0.2;
  vAt = transformed;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform float uTime;\nvarying float vMove;\nvarying vec3 vAt;\nvoid main() {')
        .replace('#include <color_fragment>', `#include <color_fragment>
  if (vMove > 2.5) {
    float stripe = smoothstep(0.55, 0.95, sin((vAt.y * 2.2 + uTime * 3.0 + (vAt.x + vAt.z) * 1.6) * 3.14159));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), stripe * 0.6);
  } else if (vMove > 0.5 && vMove < 1.5) {
    // Thin wavy glints drifting across.
    float ripple = smoothstep(0.9, 1.0, sin(vAt.x * 2.3 + sin(vAt.z * 3.1 + uTime) * 0.9 + uTime * 1.2))
      * smoothstep(0.1, 0.8, sin(vAt.z * 2.7 - uTime * 0.7));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), ripple * 0.5);
  }`);
      patch?.(shader);
    };
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.frustumCulled = false; // one mesh for water anywhere in the world
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
  }

  update(seconds: number): void {
    this.time.value = seconds % 1000;
    if (this.drawn === this.streams.version) return;
    this.drawn = this.streams.version;
    const g = buildWaterGeometry(this.world, this.streams);
    const next = new THREE.BufferGeometry();
    next.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
    next.setAttribute('color', new THREE.BufferAttribute(g.colors, 3));
    next.setAttribute('aMove', new THREE.BufferAttribute(g.moves, 1));
    next.setIndex(new THREE.BufferAttribute(g.indices, 1));
    this.mesh.geometry.dispose();
    this.mesh.geometry = next;
    this.mesh.visible = g.indices.length > 0;
  }
}
