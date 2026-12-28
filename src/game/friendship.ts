import type { JobDef } from '../content/jobs';
import type { HomeVillagerId } from '../content/villagers';
import { MAX_HEARTS, PRESENTS, jobDef, type FriendState } from '../core/friendSave';
import { MAX_STACK, type Inventory } from '../core/inventory';
import { ITEMS, ItemId, isItemId, type StackId } from '../core/items';
import type { ShopId } from '../core/shops';

/**
 * The rules of friendship hearts and picture jobs. Pure: no DOM, no sound. Hearts only rise, a job
 * never fails or runs out, and the bag is only ever taken from on his own tick, all or nothing.
 */
export const JOB_COINS = 3;
/** Seconds of play a villager rests after a job. Not saved, like Bramble's gift clock. */
export const REST_SECONDS = 180;

export const FAVOURITE: Record<HomeVillagerId, ItemId> = {
  bramble: ItemId.Cake, pebble: ItemId.Carrot, fern: ItemId.Apple, willow: ItemId.Biscuit,
};

export type FriendBag = Pick<Inventory, 'count' | 'add' | 'remove'>;

export interface ActiveJob { who: HomeVillagerId; job: JobDef; have: number; ready: boolean }

/** The local date, as saved: YYYY-MM-DD. */
export const localDay = (now: Date = new Date()): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

export class Friends {
  private readonly rest = new Map<HomeVillagerId, number>();
  /** Called when hearts have risen (for the pictures over their head). */
  onHearts: (who: HomeVillagerId) => void = () => {};

  constructor(readonly state: FriendState, private readonly bag: FriendBag, private readonly today: () => string = localDay) {}

  /** Seconds of play. */
  tick(dt: number): void {
    if (dt <= 0) return;
    for (const [who, left] of this.rest) {
      if (left <= dt) this.rest.delete(who); else this.rest.set(who, left - dt);
    }
  }

  hearts(who: HomeVillagerId): number {
    return this.state.hearts[who] ?? 0;
  }

  bestFriend(who: HomeVillagerId): boolean {
    return this.hearts(who) >= MAX_HEARTS;
  }

  private raise(who: HomeVillagerId): boolean {
    if (this.bestFriend(who)) return false;
    this.state.hearts[who] = this.hearts(who) + 1;
    this.onHearts(who);
    return true;
  }

  /** The job he has, with how far along it is. */
  active(): ActiveJob | null {
    const j = this.state.job;
    if (!j) return null;
    const job = jobDef(j.who, j.at);
    const have = Math.min(job.n, job.kind === 'bring' ? this.bag.count(job.id!) : j.have);
    return { who: j.who, job, have, ready: have >= job.n };
  }

  /** What this villager would ask now: nothing while resting, or while he is already doing theirs. */
  offer(who: HomeVillagerId): JobDef | null {
    if (this.state.job?.who === who || this.rest.has(who)) return null;
    return jobDef(who, this.state.turn[who] ?? 0);
  }

  /** He ticked the offer. A job he had before is simply put down; nothing is taken. */
  accept(who: HomeVillagerId): boolean {
    if (!this.offer(who)) return false;
    this.state.job = { who, at: this.state.turn[who] ?? 0, have: 0 };
    return true;
  }

  /** Puts this villager's job down and asks for their next one. */
  another(who: HomeVillagerId): boolean {
    if (this.state.job?.who !== who) return false;
    delete this.state.job;
    this.nextTurn(who);
    return true;
  }

  private nextTurn(who: HomeVillagerId): void {
    this.state.turn[who] = (this.state.turn[who] ?? 0) + 1;
  }

  /** Something he did; true when it counted towards the job. */
  did(kind: 'plant' | 'pick' | 'feed' | 'cat', n = 1): boolean {
    const j = this.state.job;
    if (!j || n <= 0) return false;
    const job = jobDef(j.who, j.at);
    if (job.kind !== kind || j.have >= job.n) return false;
    j.have = Math.min(job.n, j.have + n);
    return true;
  }

  /** The tick at the villager whose job it is: takes what was asked (all or nothing), then the coins and heart. */
  finish(who: HomeVillagerId): 'done' | 'notYet' {
    const active = this.active();
    if (!active || active.who !== who || !active.ready) return 'notYet';
    if (active.job.kind === 'bring' && !this.bag.remove(active.job.id!, active.job.n)) return 'notYet';
    delete this.state.job;
    this.nextTurn(who);
    this.rest.set(who, REST_SECONDS);
    this.bag.add(ItemId.Coin, Math.min(JOB_COINS, MAX_STACK - this.bag.count(ItemId.Coin)));
    this.raise(who);
    return 'done';
  }

  /** The picture on the food button: their favourite if he has it, else another food in his hand, else none. */
  foodFor(who: HomeVillagerId, selected: StackId | 'hand'): ItemId | null {
    const fav = FAVOURITE[who];
    if (this.bag.count(fav) > 0) return fav;
    return selected !== 'hand' && isItemId(selected) && ITEMS[selected].edible && this.bag.count(selected) > 0 ? selected : null;
  }

  /**
   * He pressed the food button. A heart takes one favourite, at most once a day; anything else (another
   * food, a second time today, a best friend) gets thanks and nothing is taken.
   */
  share(who: HomeVillagerId, food: ItemId): 'heart' | 'thanks' {
    const day = this.today();
    if (food !== FAVOURITE[who] || this.bestFriend(who) || day <= (this.state.shared[who] ?? '') || !this.bag.remove(food, 1)) return 'thanks';
    this.state.shared[who] = day;
    this.raise(who);
    return 'heart';
  }

  /** The first trade ever with a shopkeeper is worth a heart. True the first time. */
  traded(shop: ShopId): boolean {
    if (this.state.traded[shop]) return false;
    this.state.traded[shop] = true;
    this.raise(shop);
    return true;
  }

  /** A best friend's present: all of it at once, or kept waiting until his bag has room. Null: nothing due. */
  present(who: HomeVillagerId): 'given' | 'waiting' | null {
    if (!this.bestFriend(who) || this.state.gifts[who]) return null;
    const { id, n } = PRESENTS[who];
    if (this.bag.count(id) + n > MAX_STACK) return 'waiting';
    this.bag.add(id, n);
    this.state.gifts[who] = true;
    return 'given';
  }

}
