import { newSessionId } from './signalling';

export const OFFER_LIFETIME_MS = 5 * 60_000;

export class VisitOffer {
  readonly id = newSessionId();
  private readonly expires: number;
  private used = false;
  private revoked = false;

  constructor(private readonly now: () => number = Date.now) {
    this.expires = now() + OFFER_LIFETIME_MS;
  }

  get remaining(): number {
    return this.revoked ? 0 : Math.max(0, this.expires - this.now());
  }

  claim(): boolean {
    if (this.used || this.remaining === 0) return false;
    this.used = true;
    return true;
  }

  close(): void { this.revoked = true; }
}
