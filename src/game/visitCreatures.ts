import type { World } from '../core/world';
import { castVoxelRay, type VoxelHit } from '../render/voxelRay';
import type { Cell } from '../core/pathfind';
import { ANIMAL_KINDS } from '../render/animals';
import { DINO_KINDS } from '../render/dinos';
import {
  CREATURE_LIMIT, CREATURE_RANGE, CreatureType, HEADING_SCALE, POSITION_SCALE, withinPetReach,
  type Creature, type Location, type PetType,
} from '../net/creatures';
import { ANIMAL_STATES, type Herd } from './animals';
import type { DinoHerd } from './dinos';
import type { GrumpSystem } from './grumps';
import type { Pal } from './pal';

export const DINO_STATES = ['idle', 'walk', 'happy'] as const;
export const GRUMP_KINDS = ['jelly', 'cloud'] as const;

export class VisitCreatures {
  private readonly hit: VoxelHit = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, t: 0 };

  constructor(private readonly world: World, private readonly herd: Herd, private readonly dinos: DinoHerd | null,
    private readonly grumps: GrumpSystem, private readonly pal: Pal) {}

  nearby(feet: Cell): Creature[] {
    const out: Creature[] = [];
    const add = (type: CreatureType, id: number, kind: number, coat: number, state: number, p: Location, heading: number) => {
      if (out.length >= CREATURE_LIMIT || !(p.x >= 0 && p.x < this.world.sizeX && p.y >= 0
        && p.y <= this.world.sizeY && p.z >= 0 && p.z < this.world.sizeZ) || Math.hypot(p.x - feet[0] - 0.5, p.y - feet[1], p.z - feet[2] - 0.5) > CREATURE_RANGE) return;
      const turn = Math.round(heading * HEADING_SCALE / (2 * Math.PI)) & (HEADING_SCALE - 1);
      out.push([type, id, kind, coat, state, Math.floor(p.x * POSITION_SCALE), Math.floor(p.y * POSITION_SCALE),
        Math.floor(p.z * POSITION_SCALE), turn]);
    };
    add(CreatureType.Pip, 0, 0, 0, 0, this.pal.pos, this.pal.heading);
    for (const a of this.herd.animals) {
      add(CreatureType.Animal, a.id, ANIMAL_KINDS.indexOf(a.kind), a.variant % 2, ANIMAL_STATES.indexOf(a.state), a, a.heading);
    }
    if (this.dinos) for (const d of this.dinos.dinos) {
      add(CreatureType.Dino, d.id, DINO_KINDS.indexOf(d.kind), d.variant, DINO_STATES.indexOf(d.state), d, d.heading);
    }
    for (const g of this.grumps.grumps) {
      add(CreatureType.Grump, g.id, GRUMP_KINDS.indexOf(g.kind), g.variant, g.mood, g, g.heading);
    }
    for (const f of this.grumps.friends) {
      add(CreatureType.Friend, f.id, GRUMP_KINDS.indexOf(f.kind), f.variant, 0, f, f.heading);
    }
    return out;
  }

  private canPet(feet: Cell, target: Location): boolean {
    if (!withinPetReach(feet, target)) return false;
    const x = feet[0] + 0.5, y = feet[1] + 1.4, z = feet[2] + 0.5;
    const dx = target.x - x, dy = target.y + 0.6 - y, dz = target.z - z;
    const distance = Math.hypot(dx, dy, dz);
    return distance < 0.01 || !castVoxelRay(this.world, x, y, z,
      dx / distance, dy / distance, dz / distance, distance, true, this.hit, true);
  }

  pet(type: PetType, id: number, feet: Cell): boolean {
    if (type === CreatureType.Dino) {
      const d = this.dinos?.dinos[id];
      return !!d && this.canPet(feet, d) && this.dinos!.pet(id);
    }
    const a = this.herd.animals.find(animal => animal.id === id);
    if (!a || !this.canPet(feet, a)) return false;
    this.herd.pet(id);
    return true;
  }
}
