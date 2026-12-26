// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UpdateState } from '../../src/pwa';
import { startUpdateNotice } from '../../src/ui/updateNotice';

const notice = () => document.querySelector('.update-notice');
const button = (name: string) => document.querySelector<HTMLButtonElement>(name)!;

describe('update notice', () => {
  let state: UpdateState;
  let busy: boolean;
  const apply = vi.fn<() => boolean | string>();
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    state = 'current';
    busy = false;
    apply.mockReset().mockReturnValue(true);
    startUpdateNotice({ state: () => state, apply, busy: () => busy });
  });
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

  it('appears only once an update is ready, and never over a menu or a visit', () => {
    vi.advanceTimersByTime(5_000);
    expect(notice()).toBeNull();
    state = 'downloading';
    vi.advanceTimersByTime(5_000);
    expect(notice()).toBeNull();
    state = 'ready';
    busy = true;
    vi.advanceTimersByTime(5_000);
    expect(notice()).toBeNull();
    busy = false;
    vi.advanceTimersByTime(1_000);
    expect(notice()?.textContent).toContain('A new version is ready');
    busy = true;
    vi.advanceTimersByTime(1_000);
    expect(notice()).toBeNull();
  });

  it('updates once when asked, however often it is tapped', () => {
    state = 'ready';
    vi.advanceTimersByTime(1_000);
    button('.update-now').click();
    button('.update-now').click();
    expect(apply).toHaveBeenCalledTimes(1);
    expect(notice()?.textContent).toContain('Getting the new version');
  });

  it('says so when the game cannot be saved, and can be tried again', () => {
    state = 'ready';
    apply.mockReturnValueOnce(false);
    vi.advanceTimersByTime(1_000);
    button('.update-now').click();
    expect(notice()?.textContent).toContain('could not be saved');
    button('.update-now').click();
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it('stays away once put away, and keeps its taps from the game', () => {
    const game = vi.fn();
    document.body.addEventListener('click', game);
    state = 'ready';
    vi.advanceTimersByTime(1_000);
    button('.update-later').click();
    vi.advanceTimersByTime(600_000);
    expect(notice()).toBeNull();
    expect(apply).not.toHaveBeenCalled();
    expect(game).not.toHaveBeenCalled();
  });
});
