// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UpdateState } from '../../src/pwa';
import { startOfflineNotice } from '../../src/ui/offlineNotice';

const notice = () => document.querySelector('.offline-notice');

describe('offline notice', () => {
  beforeEach(() => { vi.useFakeTimers(); document.body.innerHTML = ''; });
  afterEach(() => vi.useRealTimers());

  it('shows at once when offline, stays through loading, then goes by itself', () => {
    let loading = true;
    startOfflineNotice(() => 'offline', () => loading);
    expect(notice()?.textContent).toContain('Playing offline');
    vi.advanceTimersByTime(60_000);
    expect(notice()).not.toBeNull();
    loading = false;
    vi.advanceTimersByTime(7_000);
    expect(notice()).not.toBeNull();
    vi.advanceTimersByTime(1_500);
    expect(notice()).toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(notice()).toBeNull();
  });

  it('shows when a check fails late, and goes as soon as the tablet is online', () => {
    let state: UpdateState = 'checking';
    startOfflineNotice(() => state, () => false);
    vi.advanceTimersByTime(5_000);
    expect(notice()).toBeNull();
    state = 'offline';
    vi.advanceTimersByTime(500);
    expect(notice()).not.toBeNull();
    state = 'checking';
    vi.advanceTimersByTime(500);
    expect(notice()).toBeNull();
  });

  it('goes when tapped, does not come back, and keeps the tap from the game', () => {
    const game = vi.fn();
    for (const type of ['pointerdown', 'click']) document.body.addEventListener(type, game);
    startOfflineNotice(() => 'offline', () => false);
    notice()!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    (notice() as HTMLButtonElement).click();
    expect(notice()).toBeNull();
    expect(game).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(notice()).toBeNull();
  });

  it('never appears online, or long after the start', () => {
    let state: UpdateState = 'current';
    startOfflineNotice(() => state, () => false);
    vi.advanceTimersByTime(31_000);
    state = 'offline';
    vi.advanceTimersByTime(60_000);
    expect(notice()).toBeNull();
  });
});
