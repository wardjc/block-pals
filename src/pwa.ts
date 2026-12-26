import { registerSW } from 'virtual:pwa-register';
import { decidePwaUpdate, shouldHoldPwaLoading, type PwaUpdateContext } from './game/pwaUpdatePolicy';

/** One small request, so a new version is noticed within minutes while he plays. */
const UPDATE_INTERVAL_MS = 10 * 60 * 1000;
const INITIAL_CHECK_MS = 2_000;
const STARTUP_WAIT_MS = 15_000;

export type UpdateState = 'unknown' | 'checking' | 'current' | 'downloading' | 'ready' | 'failed' | 'offline';

export function startPwaUpdates(blockingOverlay: (interacted: boolean) => boolean, visitActive = () => false) {
  const serviceWorker = navigator.serviceWorker;
  let initialController = serviceWorker?.controller;
  let registration: ServiceWorkerRegistration | undefined;
  let requestedWorker: ServiceWorker | null = null;
  let starting = true;
  let interacted = false;
  let hiddenSaveSucceeded = false;
  let reloading = false;
  let forced = false; // a grown-up pressed "Update now" and the game has been saved
  let checks = 0;
  let check: 'unknown' | 'ok' | 'failed' = 'unknown';
  let installFailed = false;
  const initialCheckDeadline = performance.now() + INITIAL_CHECK_MS;
  let initialCheckPending = Boolean(initialController);
  let startupDeadline: number | undefined;

  function updateContext(now: number): PwaUpdateContext {
    const controller = serviceWorker?.controller;
    // The first claim on a fresh install establishes the baseline for this page.
    if (controller && !initialController && controller !== requestedWorker) initialController = controller;
    const changed = controller && controller !== initialController;
    const waiting = registration?.active ? registration.waiting : null;
    if (requestedWorker?.state === 'redundant') requestedWorker = null;
    let status: PwaUpdateContext['status'] = 'current';
    if (reloading) status = 'reloading';
    else if (changed) status = 'controlling';
    else if (waiting?.state === 'installed' && waiting !== requestedWorker) status = 'waiting';
    else if (requestedWorker || (registration?.active?.state === 'activating' && initialController
      && registration.active !== initialController)) status = 'activating';
    else if (registration?.active && registration.installing?.state === 'installing') status = 'installing';
    if (status !== 'current') initialCheckPending = false;

    return {
      status, interacted, hiddenSaveSucceeded,
      starting: starting && navigator.onLine !== false && now < (startupDeadline ?? Infinity),
      hidden: document.visibilityState === 'hidden',
      blockingOverlay: blockingOverlay(interacted),
    };
  }

  function considerUpdate(context = updateContext(performance.now())): void {
    if (visitActive()) return;
    const decision = decidePwaUpdate(forced ? { ...context, starting: true, interacted: false, hidden: false, blockingOverlay: false } : context);
    const waiting = registration?.waiting;
    if (decision === 'apply' && waiting) {
      requestedWorker = waiting;
      void updateSW(true).catch(() => {
        if (requestedWorker === waiting) {
          requestedWorker = null;
          starting = false;
        }
      });
    } else if (decision === 'reload') {
      reloading = true;
      window.location.reload();
    }
  }

  function checkForUpdate(): Promise<unknown> | undefined {
    considerUpdate();
    if (!registration) return undefined;
    checks++;
    // A failed check is normal offline. The next wake or interval will check again.
    return registration.update().then(() => { check = 'ok'; }, () => { check = 'failed'; }).finally(() => { checks--; });
  }

  /** An install that ends as redundant without ever waiting has failed (usually no room on the tablet). */
  function watchInstall(worker: ServiceWorker | null | undefined): void {
    if (!worker?.addEventListener) return;
    let installed = false;
    installFailed = false;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed') installed = true;
      if (worker.state === 'redundant' && !installed) installFailed = true;
    });
  }

  const updateSW = registerSW({
    immediate: true,
    onRegisteredSW: (_url, registered) => {
      registration = registered;
      watchInstall(registered?.installing);
      registered?.addEventListener?.('updatefound', () => watchInstall(registered.installing));
      initialCheckPending = !!registered?.active && performance.now() < initialCheckDeadline;
      void checkForUpdate()?.then(() => { initialCheckPending = false; });
    },
    onRegisterError: () => { initialCheckPending = false; },
    onNeedRefresh: () => considerUpdate(),
    // Activation takes time. Recheck safety when the new worker actually takes control.
    onNeedReload: () => considerUpdate(),
  });
  // A worker activated by another tab can take control without a Workbox waiting event here.
  serviceWorker?.addEventListener('controllerchange', () => considerUpdate());

  document.addEventListener('visibilitychange', () => {
    hiddenSaveSucceeded = false;
    if (document.visibilityState === 'visible') checkForUpdate();
  });
  window.setInterval(checkForUpdate, UPDATE_INTERVAL_MS);

  const noteInteraction = (): void => { interacted = true; };
  // Capture input even during loading and before overlays can consume it.
  for (const event of ['pointerdown', 'keydown', 'click', 'wheel']) {
    window.addEventListener(event, noteInteraction, { capture: true, once: true });
  }
  return {
    holdLoading: (): boolean => {
      const now = performance.now();
      startupDeadline ??= now + STARTUP_WAIT_MS;
      const context = updateContext(now);
      if (shouldHoldPwaLoading(context, navigator.onLine !== false,
        initialCheckPending && now < initialCheckDeadline, startupDeadline - now)) {
        considerUpdate(context);
        return true;
      }
      starting = false;
      // A worker still waiting at the next safe moment can receive a fresh request.
      if (requestedWorker === registration?.waiting) requestedWorker = null;
      return false;
    },
    /** For the grown-ups' menu. */
    state: (): UpdateState => {
      const { status } = updateContext(performance.now());
      if (status === 'waiting' || status === 'controlling') return 'ready';
      if (status !== 'current') return 'downloading';
      if (navigator.onLine === false) return 'offline';
      if (checks > 0) return 'checking';
      if (installFailed) return 'failed';
      return check === 'ok' ? 'current' : check === 'failed' ? 'offline' : 'unknown';
    },
    check: (): void => { void checkForUpdate(); },
    /** Switches to a downloaded update now. Call only once the game is saved. */
    applyNow: (): void => { forced = true; requestedWorker = null; considerUpdate(); },
    afterHiddenSave: () => {
      hiddenSaveSucceeded = true;
      considerUpdate();
    },
  };
}
