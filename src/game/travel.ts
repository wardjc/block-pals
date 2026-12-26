/** Going through the star arch: walk to it, fade, save, mark the other land, reload. */

export interface TravelDeps {
  /** Resolves when the picture is fully white-gold. */
  fade(): Promise<void>;
  /** Saves the land he is leaving. False: he stays. */
  save(): boolean;
  /** Marks the land the next load opens in; from here no save may run. False: he stays. */
  beforeLeaving?(): Promise<void>;
  mark(): boolean;
  reload(): void;
}

let travelling = false;

/** True once he is on his way; it stays true, because the page is about to be replaced. */
export async function travel(d: TravelDeps): Promise<boolean> {
  if (travelling) return false;
  travelling = true;
  let left = false;
  try {
    await d.fade();
    if (!d.save()) return false;
    if (d.beforeLeaving) await d.beforeLeaving();
    if (d.mark()) {
      left = true;
      d.reload();
    }
  } catch (e) {
    console.warn('Block Pals: the trip through the arch did not start', e);
  } finally {
    if (!left) travelling = false;
  }
  return left;
}

/** The reload never came: he is still here, and may try again. */
export function travelAbandoned(): void {
  travelling = false;
}

/** He goes through from this close. The same reach as petting an animal. */
export const ARCH_USE_REACH = 3;
/** Standing right in front of it. */
const AT_ARCH = 1.6;
/** Stopped this long means the walk is over (one frame between two paths is not a stop). */
const STOPPED_SECONDS = 0.25;

/**
 * He asked to use the arch: wait for the walk to bring him there. `anywhere` (the way home from the sky) still lets him
 * through when he cannot get near it, because he dug or built round it: he must always be able to go home.
 */
export class ArchWalk {
  private wanted = false;
  private still = 0;

  constructor(private readonly anywhere = false) {}

  get waiting(): boolean {
    return this.wanted;
  }

  want(): void {
    this.wanted = true;
    this.still = 0;
  }

  cancel(): void {
    this.wanted = false;
  }

  /** True once, when he should go through. */
  update(dt: number, distance: number, moving: boolean): boolean {
    if (!this.wanted) return false;
    this.still = moving ? 0 : this.still + Math.max(0, dt);
    const stopped = this.still >= STOPPED_SECONDS;
    if (distance <= AT_ARCH || (stopped && (this.anywhere || distance <= ARCH_USE_REACH))) {
      this.wanted = false;
      return true;
    }
    if (stopped) this.wanted = false;
    return false;
  }
}

const ARRIVED_KEY = 'blockpals.arrived';

/** Left for the next load of this tab only: he came through the arch (rather than opening the game). */
export function noteArrival(session: Storage | null): void {
  try { session?.setItem(ARRIVED_KEY, '1'); } catch { /* he then simply starts at his saved spot */ }
}

export function takeArrival(session: Storage | null): boolean {
  try {
    const came = session?.getItem(ARRIVED_KEY) === '1';
    session?.removeItem(ARRIVED_KEY);
    return came;
  } catch {
    return false;
  }
}
