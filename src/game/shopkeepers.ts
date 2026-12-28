import type { Cell } from '../core/pathfind';
import { SHOP_IDS, type ShopId } from '../core/shops';
import type { EntityBox } from '../input/entityPick';
import { WIZARD_REACH, type ShopHit } from '../input/tap';

/**
 * Where a shopkeeper is, for taps and the pad. Everything comes from the villager's model position
 * as it is now (they may stroll), never from a cell of their house.
 */
type Spot = { x: number; y: number; z: number };

export function shopkeeperBox(shop: ShopId, at: Spot): EntityBox {
  return { type: 'shop', id: SHOP_IDS.indexOf(shop), min: [at.x - 0.4, at.y, at.z - 0.4], max: [at.x + 0.4, at.y + 1.9, at.z + 0.4] };
}

/** How far the player is from the shopkeeper (another floor counts as far) and the cell they stand in. */
export function shopkeeperHit(shop: ShopId, at: Spot, player: Spot): ShopHit {
  const far = Math.abs(at.y - player.y) > 1.5 ? WIZARD_REACH + 1 : 0;
  const cell: Cell = [Math.floor(at.x), Math.floor(at.y + 0.01), Math.floor(at.z)];
  return { shop, dist: Math.max(Math.hypot(at.x - player.x, at.z - player.z), far), cell };
}

/** For the pad: right in front of him, within two blocks or so. */
export function shopkeeperFaced(at: Spot, player: Spot, heading: number): boolean {
  if (Math.abs(player.y - at.y) > 1 || Math.hypot(at.x - player.x, at.z - player.z) > 2.2) return false;
  let d = Math.abs(Math.atan2(at.x - player.x, at.z - player.z) - heading) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d < Math.PI / 3;
}
