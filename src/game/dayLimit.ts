/** Pip says it is nearly time to stop when this much is left. */
export const WARN_MS = 5 * 60_000;

export interface DayMoment {
  /** Play time left today, or null with no daily play time. */
  left: number | null;
  /** The "See you tomorrow!" screen is up. */
  ended: boolean;
  /** Pip may speak now: no menu, nobody talking. */
  mayWarn: boolean;
  /** He is not in the middle of anything: a puzzle, a shop, a menu, a visit. */
  mayEnd: boolean;
}

/** What the daily play time asks for now. The warning comes once each time the time runs low; more time earns a new one. */
export class DayLimit {
  private warned = false;

  next(m: DayMoment): 'warn' | 'end' | 'resume' | null {
    if (m.ended) return m.left === null || m.left > 0 ? 'resume' : null;
    if (m.left === null || m.left > WARN_MS) { this.warned = false; return null; }
    if (m.left > 0) return !this.warned && m.mayWarn ? 'warn' : null;
    return m.mayEnd ? 'end' : null;
  }

  /** The warning was really said. */
  told(): void {
    this.warned = true;
  }
}
