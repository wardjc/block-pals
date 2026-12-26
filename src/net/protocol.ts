import { BLOCKS, isCarriable, type BlockId } from '../core/blocks';
import { SKY_WORLD, WORLD } from '../core/bounds';
import { MAX_STACK } from '../core/inventory';
import { isItemId, isStackId, ITEMS, type StackId } from '../core/items';
import type { Cell } from '../core/pathfind';
import type { Land } from '../core/skySave';
import { CREATURE_FRAME_BYTES, CreatureType, creatureId, validCreatures, type Creature, type PetType } from './creatures';
import type { HeroId } from '../render/variants';

export const VERSION = 1;
export const MAX_MESSAGE_BYTES = 48_000;
// Four small integers and punctuation per edit. Leave room for the envelope.
const EDITS_PER_MESSAGE = 2_000;
export type Bounds = { x: number; y: number; z: number };
export type Edit = [...Cell, BlockId];
export type Stacks = [StackId, number][];
export type Action = 'dig' | 'place' | 'plant' | 'help' | 'open';
export type Failure = 'build' | 'snapshot' | 'closed' | 'timeout' | 'storage' | 'protocol' | 'travel' | 'connection';
export type Pose = { x: number; y: number; z: number; heading: number; hero: HeroId };

export type Message =
  | { type: 'hello'; session: string; build: string }
  | { type: 'snapshot'; build: string; land: Land; seed: number; gen: number; count: number; feet: Cell }
  | { type: 'snapshot-edits'; index: number; edits: Edit[] }
  | { type: 'snapshot-end'; checksum: number }
  | { type: 'snapshot-ok' }
  | { type: 'travel-ok' }
  | { type: 'ready'; patches: number }
  | { type: 'patch'; index: number; edits: Edit[] }
  | { type: 'move'; id: number; feet: Cell; heading: number }
  | { type: 'position'; id: number; feet: Cell }
  | { type: 'hero'; hero: HeroId }
  | ({ type: 'host-pose' } & Pose)
  | { type: 'creatures'; rows: Creature[]; pose: Pose; stars: number; arch: Cell | null; tree: Cell | null }
  | { type: 'hidden'; hidden: boolean }
  | { type: 'pet'; id: number; creature: PetType; target: number }
  | { type: 'intent'; id: number; action: Action; cell: Cell; held?: StackId }
  | { type: 'result'; id: number; accepted: boolean; bag: Stacks; patches: number }
  | { type: 'end'; reason: Failure };

export const landBounds = (land: Land): Bounds => land === 'home' ? WORLD : SKY_WORLD;
const encoder = new TextEncoder();
export const wireBytes = (wire: string): number => encoder.encode(wire).length;
export const isSessionId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const build = (value: unknown): boolean => typeof value === 'string' && /^[a-zA-Z0-9._+-]{1,80}$/.test(value);
const uint = (n: unknown, max = 0xffffffff): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= max;
const sequence = (n: unknown): boolean => uint(n) && n > 0;
const hero = (id: unknown): boolean => typeof id === 'string' && /^[A-F]$/.test(id);
const coordinate = (n: unknown, max: number): boolean => typeof n === 'number' && n >= 0 && n < max;
const heading = (n: unknown): boolean => typeof n === 'number' && Math.abs(n) <= Math.PI * 2;

function validPose(value: Record<string, unknown>, box: Bounds): boolean {
  return hero(value.hero) && heading(value.heading)
    && coordinate(value.x, box.x) && coordinate(value.y, box.y + 1) && coordinate(value.z, box.z);
}

export function isCell(value: unknown, box: Bounds): value is Cell {
  return isCoordinate(value, box, box.y - 1);
}

/** A player can stand on the highest block, with their body above the world's cells. */
export function isFeet(value: unknown, box: Bounds): value is Cell {
  return isCoordinate(value, box, box.y);
}

function isCoordinate(value: unknown, box: Bounds, maxY: number): value is Cell {
  return Array.isArray(value) && value.length === 3
    && uint(value[0], box.x - 1) && uint(value[1], maxY) && uint(value[2], box.z - 1);
}

function validEdits(value: unknown, box: Bounds): boolean {
  return Array.isArray(value) && value.length > 0 && value.length <= EDITS_PER_MESSAGE
    && value.every(edit => Array.isArray(edit) && edit.length === 4
      && uint(edit[0], box.x - 1) && uint(edit[1], box.y - 1) && uint(edit[2], box.z - 1)
      && uint(edit[3], 255) && Object.hasOwn(BLOCKS, edit[3]));
}

function validBag(value: unknown): boolean {
  if (!Array.isArray(value) || value.length > 256) return false;
  const seen = new Set<number>();
  return value.every(entry => {
    if (!Array.isArray(entry) || entry.length !== 2 || !uint(entry[0]) || !isStackId(entry[0])
      || !uint(entry[1], MAX_STACK) || entry[1] === 0 || seen.has(entry[0])) return false;
    seen.add(entry[0]);
    return true;
  });
}

function validMessage(m: Record<string, unknown>, box: Bounds): boolean {
  const fields = (...keys: string[]) =>
    Object.keys(m).length === keys.length + 2 && keys.every(key => Object.hasOwn(m, key));
  switch (m.type) {
    case 'hello': return fields('session', 'build') && isSessionId(m.session) && build(m.build);
    case 'snapshot': {
      if (!fields('build', 'land', 'seed', 'gen', 'count', 'feet') || (m.land !== 'home' && m.land !== 'sky')
        || !build(m.build) || !Number.isSafeInteger(m.seed) || !sequence(m.gen)) return false;
      const size = landBounds(m.land);
      return uint(m.count, size.x * size.y * size.z) && isFeet(m.feet, size);
    }
    case 'snapshot-edits':
    case 'patch': return fields('index', 'edits') && uint(m.index) && validEdits(m.edits, box);
    case 'snapshot-end': return fields('checksum') && uint(m.checksum);
    case 'snapshot-ok':
    case 'travel-ok': return fields();
    case 'ready': return fields('patches') && uint(m.patches);
    case 'move': return fields('id', 'feet', 'heading') && sequence(m.id) && isFeet(m.feet, box)
      && heading(m.heading);
    case 'position': return fields('id', 'feet') && sequence(m.id) && isFeet(m.feet, box);
    case 'hero': return fields('hero') && hero(m.hero);
    case 'host-pose': return fields('x', 'y', 'z', 'heading', 'hero') && validPose(m, box);
    case 'creatures': return fields('rows', 'pose', 'stars', 'arch', 'tree') && uint(m.stars, 511)
      && m.pose !== null && typeof m.pose === 'object' && Object.keys(m.pose).length === 5
      && validPose(m.pose as Record<string, unknown>, box)
      && (m.arch === null || isFeet(m.arch, box)) && (m.tree === null || isFeet(m.tree, box))
      && validCreatures(m.rows, box);
    case 'hidden': return fields('hidden') && typeof m.hidden === 'boolean';
    case 'pet': return fields('id', 'creature', 'target') && sequence(m.id) && creatureId(m.target)
      && (m.creature === CreatureType.Animal || m.creature === CreatureType.Dino);
    case 'intent': {
      if (!sequence(m.id) || !isCell(m.cell, box)) return false;
      if (m.action === 'place' || m.action === 'plant') {
        return fields('id', 'cell', 'action', 'held') && uint(m.held)
          && (m.action === 'place' ? isCarriable(m.held) : isItemId(m.held) && ITEMS[m.held].kind === 'seed');
      }
      return fields('id', 'cell', 'action') && (m.action === 'dig' || m.action === 'help' || m.action === 'open');
    }
    case 'result': return fields('id', 'accepted', 'bag', 'patches') && sequence(m.id) && typeof m.accepted === 'boolean'
      && validBag(m.bag) && uint(m.patches);
    case 'end': return fields('reason')
      && ['build', 'snapshot', 'closed', 'timeout', 'storage', 'protocol', 'travel', 'connection'].some(reason => reason === m.reason);
    default: return false;
  }
}

export function decode(wire: unknown, box: Bounds = WORLD): (Message & { v: typeof VERSION }) | null {
  if (typeof wire !== 'string' || wire.length > MAX_MESSAGE_BYTES || wireBytes(wire) > MAX_MESSAGE_BYTES) return null;
  try {
    const value = JSON.parse(wire);
    return value && typeof value === 'object' && value.v === VERSION
      && (value.type !== 'creatures' || wire.length <= CREATURE_FRAME_BYTES) && validMessage(value, box) ? value : null;
  } catch {
    return null;
  }
}

export function encode(message: Message, box: Bounds = WORLD): string {
  const value = { ...message, v: VERSION };
  if (!validMessage(value, box)) throw new Error('Invalid visit message');
  const wire = JSON.stringify(value);
  if (wireBytes(wire) > (message.type === 'creatures' ? CREATURE_FRAME_BYTES : MAX_MESSAGE_BYTES)) throw new Error('Visit message is too large');
  return wire;
}

export function* chunkEdits(edits: readonly Edit[]): Generator<Edit[]> {
  for (let i = 0; i < edits.length; i += EDITS_PER_MESSAGE) yield edits.slice(i, i + EDITS_PER_MESSAGE);
}

/** FNV-1a over every cell, in World.buffer order. Used to detect divergent worlds. */
export function worldChecksum(cells: Uint8Array): number {
  let hash = 0x811c9dc5;
  for (const cell of cells) hash = Math.imul(hash ^ cell, 0x01000193);
  return hash >>> 0;
}
