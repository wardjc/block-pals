import { VILLAGERS, type HomeVillagerId } from '../content/villagers';
import type { Cell } from '../core/pathfind';
import type { EntityBox } from '../input/entityPick';
import { WIZARD_REACH, type VillagerHit } from '../input/tap';

/**
 * Where a home villager is, for taps and the pad. Everything comes from the villager's model position
 * as it is now (they may stroll), never from a cell of their house.
 */
type Spot = { x: number; y: number; z: number };

export function villagerBox(who: HomeVillagerId, at: Spot): EntityBox {
  return { type: 'villager', id: VILLAGERS.findIndex(v => v.id === who), min: [at.x - 0.4, at.y, at.z - 0.4], max: [at.x + 0.4, at.y + 1.9, at.z + 0.4] };
}

/** How far the player is from the villager (another floor counts as far) and the cell they stand in. */
export function villagerHit(who: HomeVillagerId, at: Spot, player: Spot): VillagerHit {
  const far = Math.abs(at.y - player.y) > 1.5 ? WIZARD_REACH + 1 : 0;
  const cell: Cell = [Math.floor(at.x), Math.floor(at.y + 0.01), Math.floor(at.z)];
  return { who, dist: Math.max(Math.hypot(at.x - player.x, at.z - player.z), far), cell };
}

/** For the pad: right in front of him, within two blocks or so. */
export function villagerFaced(at: Spot, player: Spot, heading: number): boolean {
  if (Math.abs(player.y - at.y) > 1 || Math.hypot(at.x - player.x, at.z - player.z) > 2.2) return false;
  let d = Math.abs(Math.atan2(at.x - player.x, at.z - player.z) - heading) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d < Math.PI / 3;
}
