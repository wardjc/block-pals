import type { UpdateState } from '../pwa';

const TICK_MS = 1_000;

interface Deps {
  state(): UpdateState;
  /** Saves the game, then restarts it in the new version. Anything but true: not done, and nothing has changed. */
  apply(): boolean | string;
  /** A menu, a visit, the loading picture: not the moment. The message waits, or steps aside. */
  busy(): boolean;
}

/**
 * Says when a new version has been downloaded, with a button to restart into it. Put away, it stays away until the game
 * is next opened, and the update then arrives by itself as always.
 */
export function startUpdateNotice(d: Deps): void {
  let el: HTMLElement | null = null;
  let restarting = false;
  const stop = (): void => { window.clearInterval(timer); el?.remove(); };

  const make = (): HTMLElement => {
    const box = document.createElement('div');
    box.className = 'update-notice';
    const words = document.createElement('span');
    words.setAttribute('role', 'status');
    words.textContent = 'A new version is ready.';
    const now = document.createElement('button');
    now.type = 'button';
    now.className = 'update-now';
    now.textContent = 'Update now';
    now.addEventListener('click', () => {
      if (restarting) return;
      const done = d.apply();
      if (done === true) {
        restarting = true;
        now.hidden = later.hidden = true;
        words.textContent = 'Saved. Getting the new version…';
      } else words.textContent = typeof done === 'string' ? done : 'The game could not be saved, so it has not been updated.';
    });
    const later = document.createElement('button');
    later.type = 'button';
    later.className = 'update-later';
    later.setAttribute('aria-label', 'Not now');
    later.innerHTML = '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">'
      + '<path d="M4 4 16 16M16 4 4 16" stroke="#3d4b57" stroke-width="3" stroke-linecap="round"/></svg>';
    later.addEventListener('click', stop);
    // These taps are for the message only: they must not also walk him somewhere.
    for (const type of ['pointerdown', 'pointerup', 'click']) box.addEventListener(type, e => e.stopPropagation());
    box.append(words, now, later);
    return box;
  };

  const timer = window.setInterval(() => {
    if (restarting) return;
    const show = d.state() === 'ready' && !d.busy();
    if (show && !el) document.body.appendChild(el = make());
    else if (!show && el) { el.remove(); el = null; }
  }, TICK_MS);
}
