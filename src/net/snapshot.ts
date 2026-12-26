import { SKY_GEN } from '../core/bounds';
import { generateSky } from '../core/sky';
import type { World } from '../core/world';
import { GEN_VERSION, generateWorld } from '../core/worldgen';
import { isFeet, landBounds, worldChecksum, type Edit, type Message } from './protocol';

export type SnapshotHeader = Extract<Message, { type: 'snapshot' }>;

export function generateVisit(header: SnapshotHeader): World {
  if (header.gen !== (header.land === 'home' ? GEN_VERSION : SKY_GEN)) throw new Error('Unknown visit generator');
  return (header.land === 'home' ? generateWorld(header.seed) : generateSky(header.seed)).world;
}

export class Snapshot {
  private readonly edits: Uint32Array;
  private readonly seen: Uint8Array;
  private readonly size: ReturnType<typeof landBounds>;
  private received = 0;
  private chunk = 0;

  constructor(readonly header: SnapshotHeader) {
    this.size = landBounds(header.land);
    this.edits = new Uint32Array(header.count);
    this.seen = new Uint8Array(Math.ceil(this.size.x * this.size.y * this.size.z / 8));
  }

  append(index: number, edits: Edit[]): boolean {
    if (index !== this.chunk++ || this.received + edits.length > this.edits.length) return false;
    const { x: width, z: depth } = this.size;
    for (const [x, y, z, id] of edits) {
      const cell = x + width * (z + y * depth);
      const byte = cell >>> 3, mask = 1 << (cell & 7);
      if (this.seen[byte] & mask) return false;
      this.seen[byte] |= mask;
      this.edits[this.received++] = cell * 256 + id;
    }
    return true;
  }

  assemble(world: World, checksum: number): boolean {
    const box = { x: world.sizeX, y: world.sizeY, z: world.sizeZ };
    if (this.received !== this.edits.length || !isFeet(this.header.feet, box)) return false;
    const { x: width, z: depth } = this.size;
    for (const packed of this.edits) {
      const cell = packed >>> 8;
      const x = cell % width, y = Math.floor(cell / (width * depth)), z = Math.floor(cell / width) % depth;
      if (!world.inBounds(x, y, z)) return false;
      // Visitors never serialise edit history. Their copy only needs the current cells.
      world.buffer[x + world.sizeX * (z + y * world.sizeZ)] = packed & 255;
    }
    return worldChecksum(world.buffer) === checksum;
  }
}
