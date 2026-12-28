import { MAX_STACK, type Inventory } from '../core/inventory';
import { ItemId, type StackId } from '../core/items';
import { SHOPS, SHOP_IDS, type Deal, type ShopId } from '../core/shops';

/**
 * Trading with the shopkeepers. Pure, and all or nothing like the wizard's trades: if he has too
 * little, or coins or goods would pass 99, nothing changes. Coins only leave the bag in `buy`.
 */

export const COIN = ItemId.Coin;
/** Never stuck: this many coins from Bramble... */
export const GIFT_COINS = 3;
/** ...at most once in this much play. The clock is not saved. */
export const GIFT_EVERY_SECONDS = 600;

/** The part of the bag a trade uses. The real `Inventory` fits it. */
export type Purse = Pick<Inventory, 'count' | 'add' | 'remove'>;

export type ShopResult =
  | { ok: true }
  | { ok: false; why: 'needCoins'; short: number }
  | { ok: false; why: 'bagFull' | 'needGoods' | 'coinsFull' };

/** Swaps `give` for `take` once both are known to fit. */
function swap(inv: Purse, give: StackId, giveN: number, take: StackId, takeN: number): void {
  inv.remove(give, giveN);
  inv.add(take, takeN);
}

export function buy(inv: Purse, deal: Deal): ShopResult {
  const short = deal.price - inv.count(COIN);
  if (short > 0) return { ok: false, why: 'needCoins', short };
  if (inv.count(deal.id) + deal.n > MAX_STACK) return { ok: false, why: 'bagFull' };
  swap(inv, COIN, deal.price, deal.id, deal.n);
  return { ok: true };
}

export function sell(inv: Purse, deal: Deal): ShopResult {
  if (inv.count(deal.id) < deal.n) return { ok: false, why: 'needGoods' };
  if (inv.count(COIN) + deal.price > MAX_STACK) return { ok: false, why: 'coinsFull' };
  swap(inv, deal.id, deal.n, COIN, deal.price);
  return { ok: true };
}

/** What this shop can be offered: only things he has at least as many of as the price asks. */
export const sellable = (inv: Purse, shop: ShopId): Deal[] => SHOPS[shop].buys.filter(d => inv.count(d.id) >= d.n);

export const hasSomethingToSell = (inv: Purse): boolean => SHOP_IDS.some(s => sellable(inv, s).length > 0);

/** Bramble's gift and its clock. */
export class ShopGift {
  private since = GIFT_EVERY_SECONDS;

  /** Seconds of play. */
  tick(dt: number): void {
    if (dt > 0) this.since += dt;
  }

  /** Puts the coins in the bag if he is stuck and it is time; true when it did. */
  claim(inv: Purse): boolean {
    if (this.since < GIFT_EVERY_SECONDS || inv.count(COIN) >= 2 || hasSomethingToSell(inv)) return false;
    this.since = 0;
    inv.add(COIN, GIFT_COINS);
    return true;
  }
}
