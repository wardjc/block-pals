export const VISIT_RECOVERY_MS = 30_000;

/** Each interruption gets one grace period, even if the transport later reports a hard failure. */
export class VisitRecovery {
  private timer?: ReturnType<typeof setTimeout>;
  private until = 0;

  constructor(private readonly finish: () => void) {}

  get waiting(): boolean { return this.timer !== undefined; }

  change(online: boolean): void {
    if (online) {
      if (this.waiting && Date.now() >= this.until) this.finish();
      this.clear();
    } else if (!this.waiting) {
      this.until = Date.now() + VISIT_RECOVERY_MS;
      this.timer = setTimeout(this.finish, VISIT_RECOVERY_MS);
    }
  }

  clear(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}
