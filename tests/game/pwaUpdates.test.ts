import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'virtual:pwa-register';
import { startPwaUpdates } from '../../src/pwa';

const { registerSW } = vi.hoisted(() => ({ registerSW: vi.fn() }));
vi.mock('virtual:pwa-register', () => ({ registerSW }));

function setUp({ existing = true, online = true, check = Promise.resolve(), visitActive = (): boolean => false } = {}) {
  const active = { state: 'activated' };
  const update = { state: 'installing' };
  const registration = {
    active: existing ? active : null,
    installing: null as typeof update | null,
    waiting: null as typeof update | null,
    update: vi.fn().mockReturnValue(check),
  };
  const serviceWorker = Object.assign(new EventTarget(), { controller: registration.active });
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const reload = vi.fn();
  const window = Object.assign(new EventTarget(), { location: { reload }, setInterval });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', document);
  vi.stubGlobal('navigator', { serviceWorker, onLine: online });

  const updateSW = vi.fn().mockResolvedValue(undefined);
  registerSW.mockReturnValue(updateSW);
  const updates = startPwaUpdates(() => false, visitActive);
  const [options]: [RegisterSWOptions] = registerSW.mock.lastCall as [RegisterSWOptions];
  options.onRegisteredSW?.('/sw.js', registration as unknown as ServiceWorkerRegistration);
  return {
    updates, updateSW, reload, check: registration.update, window,
    hide() {
      document.visibilityState = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
    },
    show() {
      document.visibilityState = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
    },
    beginInstall() {
      registration.installing = update;
    },
    failInstall() {
      update.state = 'redundant';
      registration.installing = null;
    },
    install() {
      update.state = 'installed';
      registration.installing = null;
      registration.waiting = update;
      options.onNeedRefresh?.();
    },
    activate() {
      update.state = 'activated';
      registration.active = update;
      registration.waiting = null;
      serviceWorker.controller = update;
      serviceWorker.dispatchEvent(new Event('controllerchange'));
      options.onNeedReload?.();
    },
    repeatControllerChange() {
      serviceWorker.dispatchEvent(new Event('controllerchange'));
      options.onNeedReload?.();
    },
  };
}

describe('PWA update registration', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    registerSW.mockReset();
  });

  it('checks at registration, on each return to visible, and every ten minutes', () => {
    const app = setUp();
    expect(app.check).toHaveBeenCalledTimes(1);
    app.hide();
    expect(app.check).toHaveBeenCalledTimes(1);
    app.show();
    app.hide();
    app.show();
    expect(app.check).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(10 * 60 * 1000);
    expect(app.check).toHaveBeenCalledTimes(4);
  });

  it('waits for a successful save and defers reload if the app returns before activation', () => {
    const app = setUp();
    app.window.dispatchEvent(new Event('pointerdown'));
    app.install();
    app.hide();
    expect(app.updateSW).not.toHaveBeenCalled();
    app.updates.afterHiddenSave();
    expect(app.updateSW).toHaveBeenCalledExactlyOnceWith(true);
    app.show();
    app.activate();
    expect(app.reload).not.toHaveBeenCalled();
    app.hide();
    expect(app.reload).not.toHaveBeenCalled();
    app.updates.afterHiddenSave();
    app.activate();
    expect(app.reload).toHaveBeenCalledTimes(1);
  });

  it('starts immediately once a check settles with no update', async () => {
    const app = setUp();
    await vi.advanceTimersByTimeAsync(0);
    expect(app.updates.holdLoading()).toBe(false);
  });

  it('gives an unresolved initial check at most two seconds and defers a late update', () => {
    const app = setUp({ check: new Promise(() => {}) });
    expect(app.updates.holdLoading()).toBe(true);
    vi.advanceTimersByTime(2_000);
    expect(app.updates.holdLoading()).toBe(false);
    app.install();
    expect(app.updateSW).not.toHaveBeenCalled();
    app.hide();
    app.updates.afterHiddenSave();
    expect(app.updateSW).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('holds an in-progress install through activation and reloads once', () => {
    const app = setUp();
    app.beginInstall();
    expect(app.updates.holdLoading()).toBe(true);
    vi.advanceTimersByTime(3_000);
    expect(app.updates.holdLoading()).toBe(true);
    app.install();
    expect(app.updateSW).toHaveBeenCalledExactlyOnceWith(true);
    expect(app.updates.holdLoading()).toBe(true);
    app.activate();
    app.repeatControllerChange();
    expect(app.reload).toHaveBeenCalledTimes(1);
  });

  it('starts as soon as an install fails', () => {
    const app = setUp();
    app.beginInstall();
    expect(app.updates.holdLoading()).toBe(true);
    app.failInstall();
    expect(app.updates.holdLoading()).toBe(false);
  });

  it('starts offline even with an update installing', () => {
    const app = setUp({ online: false });
    app.beginInstall();
    expect(app.updates.holdLoading()).toBe(false);
  });

  it('defers a stalled install after 15 seconds and applies it after the next hidden save', () => {
    const app = setUp();
    app.beginInstall();
    expect(app.updates.holdLoading()).toBe(true);
    vi.advanceTimersByTime(15_000);
    app.install();
    expect(app.updates.holdLoading()).toBe(false);
    expect(app.updateSW).not.toHaveBeenCalled();
    app.hide();
    app.updates.afterHiddenSave();
    expect(app.updateSW).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('can retry a worker that is still waiting after the startup deadline', () => {
    const app = setUp();
    app.install();
    expect(app.updates.holdLoading()).toBe(true);
    vi.advanceTimersByTime(15_000);
    expect(app.updates.holdLoading()).toBe(false);
    expect(app.updateSW).toHaveBeenCalledTimes(1);
    app.hide();
    app.updates.afterHiddenSave();
    expect(app.updateSW).toHaveBeenCalledTimes(2);
  });

  it('starts without holding on a first install and does not reload on its first claim', () => {
    const app = setUp({ existing: false });
    app.beginInstall();
    expect(app.updates.holdLoading()).toBe(false);
    app.hide();
    app.updates.afterHiddenSave();
    app.activate();
    app.repeatControllerChange();
    expect(app.reload).not.toHaveBeenCalled();
  });

  it('does not reload a fresh page already controlled by the active worker', () => {
    const app = setUp();
    app.repeatControllerChange();
    expect(app.reload).not.toHaveBeenCalled();
  });

  it('tells grown-ups how the update is going, and switches when they ask even after play has begun', async () => {
    const app = setUp();
    expect(app.updates.state()).toBe('checking');
    await vi.advanceTimersByTimeAsync(0);
    expect(app.updates.state()).toBe('current');
    app.beginInstall();
    expect(app.updates.state()).toBe('downloading');
    app.window.dispatchEvent(new Event('pointerdown'));
    app.install();
    expect(app.updates.state()).toBe('ready');
    expect(app.updateSW).not.toHaveBeenCalled();
    app.updates.applyNow();
    expect(app.updateSW).toHaveBeenCalledTimes(1);
    app.activate();
    expect(app.reload).toHaveBeenCalledTimes(1);
  });

  it('says so when it could not check', async () => {
    const app = setUp({ check: Promise.reject(new Error('no network')) });
    await vi.advanceTimersByTimeAsync(0);
    expect(app.updates.state()).toBe('offline');
  });

  it('holds a forced update reload if a visit began while the worker was activating', () => {
    let visiting = false;
    const app = setUp({ visitActive: () => visiting });
    app.window.dispatchEvent(new Event('pointerdown'));
    app.install();
    app.updates.applyNow();
    expect(app.updateSW).toHaveBeenCalledExactlyOnceWith(true);
    visiting = true;
    app.activate();
    app.hide();
    app.updates.afterHiddenSave();
    expect(app.reload).not.toHaveBeenCalled();
    visiting = false;
    app.repeatControllerChange();
    expect(app.reload).toHaveBeenCalledTimes(1);
  });
});
