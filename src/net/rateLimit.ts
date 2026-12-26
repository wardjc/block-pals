/** A small burst allowance with a sustained rate based on the host's clock. */
export class RateLimit {
  private credit: number;
  private last: number;

  constructor(private readonly rate: number, private readonly burst: number, private readonly now: () => number) {
    this.credit = burst;
    this.last = now();
  }

  take(cost = 1): boolean {
    const current = Math.max(this.last, this.now());
    this.credit = Math.min(this.burst, this.credit + (current - this.last) * this.rate / 1000);
    this.last = current;
    if (this.credit < cost) return false;
    this.credit -= cost;
    return true;
  }
}
