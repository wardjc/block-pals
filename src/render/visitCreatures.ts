import { Box3, type Group, type Scene } from 'three';
import { ANIMAL_STATES } from '../game/animals';
import { easeHeading } from '../game/player';
import { DINO_STATES, GRUMP_KINDS } from '../game/visitCreatures';
import type { EntityBox } from '../input/entityPick';
import { CreatureType, HEADING_SCALE, POSITION_SCALE, type Creature } from '../net/creatures';
import { ANIMAL_KINDS, makeAnimalModel, poseAnimal } from './animals';
import { animatePalTrot, makePalModel, makeWalkState } from './characters';
import { animateDino, DINO_KINDS, makeDino } from './dinos';
import { CLOUD_HOVER, makeGrumpModel, wobble, type GrumpLook } from './grumps';

function mood(row: Creature): GrumpLook['mood'] {
  return row[0] === CreatureType.Friend ? 'friend' : row[4] === 0 ? 0 : 1;
}

function model(row: Creature): Group {
  const [type, , kind, coat] = row;
  switch (type) {
    case CreatureType.Animal: return makeAnimalModel(ANIMAL_KINDS[kind], coat);
    case CreatureType.Dino: return makeDino(DINO_KINDS[kind], coat);
    case CreatureType.Pip: return makePalModel();
    default: return makeGrumpModel(GRUMP_KINDS[kind], mood(row), coat);
  }
}

type Entry = {
  row: Creature; group: Group; half: number; height: number;
  x: number; y: number; z: number; heading: number; walk: ReturnType<typeof makeWalkState>;
};

export class VisitCreatureView {
  private readonly entries = new Map<number, Entry>();
  private last?: readonly Creature[];

  constructor(private readonly scene: Scene) {}

  private sync(rows: readonly Creature[]): void {
    this.last = rows;
    const seen = new Set<number>();
    for (const row of rows) {
      const [type, id, kind, coat, state, x, y, z, heading] = row;
      const key = id * 8 + type;
      seen.add(key);
      const entry = this.entries.get(key);
      if (entry && entry.row[2] === kind && entry.row[3] === coat
        && (type !== CreatureType.Grump || entry.row[4] === state)) {
        entry.row = row;
        continue;
      }
      entry?.group.removeFromParent();
      const group = model(row);
      const bounds = new Box3().setFromObject(group);
      this.scene.add(group);
      this.entries.set(key, { row, group, walk: makeWalkState(),
        x: entry?.x ?? x / POSITION_SCALE, y: entry?.y ?? y / POSITION_SCALE,
        z: entry?.z ?? z / POSITION_SCALE, heading: entry?.heading ?? heading * 2 * Math.PI / HEADING_SCALE,
        half: Math.max(-bounds.min.x, bounds.max.x, -bounds.min.z, bounds.max.z), height: bounds.max.y,
      });
    }
    for (const [key, entry] of this.entries) {
      if (seen.has(key)) continue;
      entry.group.removeFromParent();
      this.entries.delete(key);
    }
  }

  draw(rows: readonly Creature[], dt: number, now: number): void {
    if (this.last !== rows) this.sync(rows);
    for (const e of this.entries.values()) {
      const [type, id, kind, , state, x, y, z, turn] = e.row;
      const dx = x / POSITION_SCALE - e.x;
      const dz = z / POSITION_SCALE - e.z;
      const distance = Math.hypot(dx, dz);
      const t = distance > 5 ? 1 : 1 - Math.exp(-12 * dt);
      e.x += dx * t;
      e.y += (y / POSITION_SCALE - e.y) * t;
      e.z += dz * t;
      e.heading = easeHeading(e.heading, turn * 2 * Math.PI / HEADING_SCALE, 12 * dt);
      e.group.position.set(e.x, e.y, e.z);
      e.group.rotation.y = e.heading;
      switch (type) {
        case CreatureType.Animal:
          poseAnimal(e.group, { x: e.x, y: e.y, z: e.z, heading: e.heading, id,
            kind: ANIMAL_KINDS[kind], state: ANIMAL_STATES[state] }, now);
          break;
        case CreatureType.Dino: animateDino(e.group, now + id * 2.3, DINO_STATES[state]); break;
        case CreatureType.Pip: animatePalTrot(e.group, e.walk, dt, distance > 5 ? 0 : distance * t); break;
        default: {
          const look = GRUMP_KINDS[kind];
          const w = wobble(look, mood(e.row), id, now);
          e.group.position.x += w.sway;
          e.group.position.y += w.lift + (look === 'cloud' ? CLOUD_HOVER : 0);
          e.group.scale.set(w.sx, w.sy, w.sz);
        }
      }
    }
  }

  boxes(): EntityBox[] {
    return Array.from(this.entries, ([key, { row, group, half, height }]) => {
      const { x, y, z } = group.position;
      return { id: key, type: row[0] <= CreatureType.Dino ? 'animal' : 'friend',
        min: [x - half, y, z - half], max: [x + half, y + height, z + half] };
    });
  }

}
