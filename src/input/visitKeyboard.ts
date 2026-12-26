import type { Action } from './mapping';

const actions: Partial<Record<string, Action>> = { Space: 'collect', KeyE: 'place', KeyQ: 'nextSlot' };
const axes = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class VisitKeyboard {
  private readonly held = new Set<string>();

  constructor(signal: AbortSignal, blocked: () => boolean, act: (action: Action) => void) {
    window.addEventListener('keydown', event => {
      if (blocked() || event.ctrlKey || event.metaKey || event.altKey
        || (event.target instanceof HTMLElement && event.target.closest('button, input, textarea, select, [contenteditable]'))) return;
      const action = actions[event.code];
      if (!action && !axes.has(event.code)) return;
      event.preventDefault();
      if (action && !event.repeat) act(action);
      if (!action) this.held.add(event.code);
    }, { signal });
    window.addEventListener('keyup', event => this.held.delete(event.code), { signal });
    window.addEventListener('blur', () => this.clear(), { signal });
  }

  clear(): void { this.held.clear(); }

  axis(positive: string, negative: string): number {
    return Number(this.held.has(positive)) - Number(this.held.has(negative));
  }
}
