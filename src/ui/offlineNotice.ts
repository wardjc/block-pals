import type { UpdateState } from '../pwa';

/** How long it stays once the game can be seen. */
const SHOW_MS = 8_000;
/** Wi-Fi with no internet behind it can take a while to be noticed. After this the moment has passed. */
const LOOK_MS = 30_000;
const TICK_MS = 500;

/**
 * At the start of a game played offline, tells a grown-up that updates could not be checked. A tap
 * puts it away, and it goes by itself after a while.
 */
export function startOfflineNotice(state: () => UpdateState, loading: () => boolean): void {
  let el: HTMLButtonElement | null = null;
  let shown = 0;
  let looked = 0;
  const close = (): void => {
    window.clearInterval(timer);
    el?.remove();
  };
  const tick = (): void => {
    const offline = state() === 'offline';
    if (offline && !el) {
      el = document.createElement('button');
      el.type = 'button';
      el.className = 'offline-notice';
      el.innerHTML = '<svg viewBox="0 0 48 40" width="44" height="37" aria-hidden="true">'
        + '<path d="M14 32a9 9 0 0 1-1-18 12 12 0 0 1 23-1 9.5 9.5 0 0 1-1 19z" fill="#cfe8fa" stroke="#4a6b84" stroke-width="3"/>'
        + '<path d="M9 37 39 4" stroke="#e8853d" stroke-width="5" stroke-linecap="round"/></svg>'
        + '<span role="status">Playing offline. Updates can’t be checked.</span>'
        + '<svg class="close" viewBox="0 0 20 20" width="20" height="20" role="img" aria-label="Close">'
        + '<path d="M4 4 16 16M16 4 4 16" stroke="#3d4b57" stroke-width="3" stroke-linecap="round"/></svg>';
      // The tap is for this message only: it must not also walk him somewhere.
      for (const type of ['pointerdown', 'pointerup']) el.addEventListener(type, e => e.stopPropagation());
      el.addEventListener('click', e => { e.stopPropagation(); close(); });
      document.body.appendChild(el);
    }
    if (!loading()) { looked += TICK_MS; if (el) shown += TICK_MS; }
    if (el ? !offline || shown >= SHOW_MS : looked >= LOOK_MS) close();
  };
  const timer = window.setInterval(tick, TICK_MS);
  tick();
}
