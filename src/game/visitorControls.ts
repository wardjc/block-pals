import { BlockId } from '../core/blocks';
import { insideWall } from '../core/bounds';
import { cropOf } from '../core/crops';
import { isItemId, ITEMS, type StackId } from '../core/items';
import { isStarBlock } from '../core/mythical';
import { GENTLE_DROP, pathTowards, type Cell } from '../core/pathfind';
import { canCollect } from '../core/placement';
import type { World } from '../core/world';
import type { Action as PadAction } from '../input/mapping';
import { resolveHold, resolveTap } from '../input/tap';
import { CreatureType, POSITION_SCALE, withinPetReach } from '../net/creatures';
import type { VisitorSession } from '../net/visitorSession';
import { Player } from './player';

type Hit = { cell: Cell; normal: Cell } | null;
const sameCell = (a: Cell, b: Cell): boolean => a.every((n, i) => n === b[i]);
const centre = ([x, y, z]: Cell) => ({ x: x + 0.5, y, z: z + 0.5 });

export function visitProtected(world: World, cell: Cell): boolean {
  const id = world.get(...cell);
  return id === BlockId.Chest || id === BlockId.ChestOpen || id === BlockId.StarBlock || isStarBlock(id);
}

export class VisitorControls {
  readonly player: Player;
  selection: StackId | 'hand' = 'hand';
  private sent?: Cell;
  private sequence = 0;
  private acknowledged: Cell;

  constructor(private readonly session: VisitorSession, private readonly world: World, feet: Cell) {
    this.player = new Player(centre(feet));
    this.acknowledged = feet;
  }

  get selected(): StackId | 'hand' {
    return this.selection !== 'hand' && this.session.bag.count(this.selection) ? this.selection : 'hand';
  }

  step(dt: number): void {
    if (this.sent) {
      if (this.session.moveAcknowledged < this.sequence) return;
      const feet = this.session.feet!;
      if (!sameCell(feet, this.sent)) {
        this.player.pos = centre(feet);
        this.player.setPath(null);
        this.player.snapVisual();
        this.acknowledged = feet;
        this.sent = undefined;
        return;
      }
      this.acknowledged = feet;
      this.sent = undefined;
    }
    this.player.update(this.world, dt);
    const feet = this.player.feetCell();
    if (!sameCell(feet, this.acknowledged) && this.session.move(feet, this.player.heading)) {
      this.sent = feet;
      this.sequence++;
    }
  }

  hold(hit: Hit, blocked: boolean, complete = false): boolean {
    if (blocked || !hit || visitProtected(this.world, hit.cell)) return false;
    const intent = resolveHold(hit, this.player.feetCell(), this.world, []);
    if (complete) {
      if (intent.kind === 'dig') this.session.request('dig', intent.cell);
      if (intent.kind === 'walkNear') this.walk(intent.block, true);
    }
    return intent.kind === 'dig';
  }

  tap(hit: Hit, blocked: boolean): void {
    if (blocked || !hit || visitProtected(this.world, hit.cell)) return;
    const feet = this.player.feetCell();
    const intent = resolveTap(hit, this.selected, feet, this.world, [feet, [feet[0], feet[1] + 1, feet[2]]], {
      plantAt: cell => cropOf(this.world.get(...cell)) !== null,
    });
    if (intent.kind === 'walk') this.walk(intent.to);
    else if (intent.kind === 'walkNear') this.walk(intent.block, true);
    else if (intent.kind === 'help') this.session.request('help', intent.cell);
    else if ((intent.kind === 'place' || intent.kind === 'plant') && this.selected !== 'hand') {
      this.session.request(intent.kind, intent.cell, this.selected);
    }
  }

  pet(key: number): void {
    const row = this.session.creatures.find(([type, id]) => id * 8 + type === key);
    if (!row) return;
    const [type, id, , , , x, y, z] = row;
    if (type !== CreatureType.Animal && type !== CreatureType.Dino) return;
    const p = { x: x / POSITION_SCALE, y: y / POSITION_SCALE, z: z / POSITION_SCALE };
    if (withinPetReach(this.player.feetCell(), p)) this.session.pet(type, id);
    else this.walk([Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)], true);
  }

  pad(action: PadAction): void {
    const held = this.selected;
    if (action === 'nextSlot') {
      const slots = this.session.bag.slots();
      const next = held === 'hand' ? 0 : slots.indexOf(held) + 1;
      this.selection = slots[next] ?? 'hand';
      return;
    }
    const [x, y, z] = this.player.feetCell();
    const h = this.player.heading;
    const front: Cell = [x + Math.round(Math.sin(h)), y, z + Math.round(Math.cos(h))];
    const above: Cell = [front[0], y + 1, front[2]];
    if ([front, above].some(cell => visitProtected(this.world, cell))) return;
    if (action === 'collect') {
      const target = [front, above].find(cell => canCollect(this.world, cell));
      if (target) this.session.request('dig', target);
      return;
    }
    if (action !== 'place') return;
    let petKey: number | undefined;
    let closest = 2.4;
    for (const [type, id, , , , px, py, pz] of this.session.creatures) {
      if (type > CreatureType.Dino || Math.abs(py / POSITION_SCALE - y) > 1.5) continue;
      const dx = px / POSITION_SCALE - this.player.pos.x;
      const dz = pz / POSITION_SCALE - this.player.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > closest || (d > 0.5 && (dx * Math.sin(h) + dz * Math.cos(h)) / d < 0.3)) continue;
      closest = d;
      petKey = id * 8 + type;
    }
    if (petKey !== undefined) { this.pet(petKey); return; }
    if (cropOf(this.world.get(...front))) this.session.request('help', front);
    else if (held !== 'hand') {
      if (!isItemId(held)) this.session.request('place', front, held);
      else if (ITEMS[held].kind === 'seed') this.session.request('plant', front, held);
    }
  }

  private walk(goal: Cell, beside = false): void {
    const world = this.world;
    const allowed = ([x, , z]: Cell) => insideWall(world, x, z) && (!beside || x !== goal[0] || z !== goal[2]);
    const approach = pathTowards(world, this.player.feetCell(), goal, allowed, 8000, GENTLE_DROP);
    if (approach && approach.distance < approach.startDistance) this.player.setPath(approach.path);
  }
}
