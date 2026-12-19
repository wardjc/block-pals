import { registerSW } from 'virtual:pwa-register';
import { decidePwaUpdate, shouldHoldPwaLoading, type PwaUpdateContext } from './game/pwaUpdatePolicy';

const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
const INITIAL_CHECK_MS = 2_000;
const STARTUP_WAIT_MS = 15_000;

export function startPwaUpdates(blockingOverlay: (interacted: boolean) => boolean) {
  const serviceWorker = navigator.serviceWorker;
  let initialController = serviceWorker?.controller;
  let registration: ServiceWorkerRegistration | undefined;
  let requestedWorker: ServiceWorker | null = null;
  let starting = true;
  let interacted = false;
  let hiddenSaveSucceeded = false;
  let reloading = false;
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
    const decision = decidePwaUpdate(context);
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
    // A failed check is normal offline. The next wake or interval will check again.
    return registration?.update().catch(() => {});
  }

  const updateSW = registerSW({
    immediate: true,
    onRegisteredSW: (_url, registered) => {
      registration = registered;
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
    afterHiddenSave: () => {
      hiddenSaveSucceeded = true;
      considerUpdate();
    },
  };
}
