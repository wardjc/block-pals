import { isStandable, pathTowards, settleCell, type Cell } from '../core/pathfind';
import type { World } from '../core/world';
import { archFront } from '../render/skyArch';

/** This close to the return arch, with a way to walk to it, the Home button is not needed. */
export const NEAR_ARCH = 6;
const CHECK_SECONDS = 0.5;
/** Plenty for the ground round the arch, and small enough to cost nothing on a tablet. */
const MAX_CELLS = 600;

/**
 * The Home button in the sky: it sets him down in front of the return arch, however he has dug or built. Bridges and
 * cloud steps are blocks he may dig away, so this is what makes sure he can always get back. It never travels.
 */
export class SkyHome {
  private near = false;
  private wait = 0;

  /** `arch` answers where the return arch stands now, moved aside first if he has dug or built on its spot. */
  constructor(private readonly world: World, private readonly arch: () => Cell) {}

  /** Whether the button shows: always, unless he is already by the arch and can walk to it. */
  offered(): boolean {
    return !this.near;
  }

  update(dt: number, feet: Cell, archCell: Cell): void {
    if (Math.hypot(feet[0] - archCell[0], feet[2] - archCell[2]) > NEAR_ARCH) { this.near = false; this.wait = 0; return; }
    this.wait -= dt;
    if (this.wait > 0 || !isStandable(this.world, feet)) return; // between two steps: as it was
    this.wait = CHECK_SECONDS;
    const way = pathTowards(this.world, feet, archFront(this.world, archCell, { x: feet[0] + 0.5, z: feet[2] + 0.5 }), () => true, MAX_CELLS);
    this.near = way !== null && way.distance === 0;
  }

  /** Where the lift sets him down: always a safe cell. */
  spot(from: { x: number; z: number }): Cell {
    return settleCell(this.world, archFront(this.world, this.arch(), from));
  }
}
