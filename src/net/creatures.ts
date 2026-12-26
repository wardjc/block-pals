import type { Cell } from '../core/pathfind';
import type { Bounds } from './protocol';

export const CREATURE_LIMIT = 48;
export const CREATURE_RANGE = 44;
export const VISIT_FRAME_MS = 125;
export const POSITION_SCALE = 32;
export const HEADING_SCALE = 128;
export const CREATURE_FRAME_BYTES = 2_240;

export const enum CreatureType { Animal, Dino, Grump, Friend, Pip }

// Position in 1/32 blocks, heading in 1/128 turns.
export type Creature = [type: CreatureType, id: number, kind: number, coat: number, state: number,
  x: number, y: number, z: number, turn: number];
export type PetType = CreatureType.Animal | CreatureType.Dino;

const uint = (n: unknown, max: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= max;
export const creatureId = (n: unknown): n is number => uint(n, 0xffffffff);
const kinds = [3, 2, 1, 1, 0];
const coats = [1, 2, 4, 4, 0];
const states = [4, 2, 1, 0, 0];

export function validCreatures(value: unknown, box: Bounds): value is Creature[] {
  if (!Array.isArray(value) || value.length > CREATURE_LIMIT) return false;
  const keys = new Set<number>();
  for (const row of value) {
    if (!Array.isArray(row) || row.length !== 9) return false;
    const [type, id, kind, coat, state, x, y, z, turn] = row;
    if (!uint(type, CreatureType.Pip) || !creatureId(id) || (type === CreatureType.Pip && id !== 0)
      || !uint(kind, kinds[type]) || !uint(coat, coats[type]) || !uint(state, states[type])
      || !uint(x, box.x * POSITION_SCALE - 1) || !uint(y, box.y * POSITION_SCALE)
      || !uint(z, box.z * POSITION_SCALE - 1) || !uint(turn, HEADING_SCALE - 1)) return false;
    const key = id * 8 + type;
    if (keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}

export type Location = { x: number; y: number; z: number };

export function withinPetReach(feet: Cell, p: Location): boolean {
  return Math.abs(feet[1] - p.y) <= 1.5 && Math.hypot(feet[0] + 0.5 - p.x, feet[2] + 0.5 - p.z) <= 3;
}
