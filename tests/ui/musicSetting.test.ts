// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ALL_SAVE_KEYS } from '../../src/core/save';
import { transferResetKeys } from '../../src/core/saveTransfer';
import { UsageTracker } from '../../src/core/usage';
import { MUSIC_SETTING_KEY, loadMusicSetting, type MusicSetting } from '../../src/audio/musicSetting';
import { DEFAULT_MAPPING } from '../../src/input/mapping';
import { GrownUps } from '../../src/ui/grownups';

let t = 0;
beforeEach(() => { vi.useFakeTimers(); t = 0; localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); });

function open(reload = () => {}) {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const saved: MusicSetting[] = [];
  let current: MusicSetting = loadMusicSetting(localStorage);
  const gu = new GrownUps(root, {
    usage: new UsageTracker(null),
    storage: localStorage,
    reload,
    captureButton: () => new Promise(() => {}),
    cancelCapture: () => {},
    getMapping: () => ({ ...DEFAULT_MAPPING }),
    onMappingSaved: () => {},
    stopAutosave: () => {},
    onOpenChange: () => {},
    now: () => t,
    getMusicSetting: () => current,
    onMusicSettingSaved: s => { current = s; saved.push(s); },
  });
  gu.holdStart(1);
  t += 3100;
  vi.advanceTimersToNextFrame();
  const [a, b] = root.querySelector('[data-testid="gate-sum"]')!.textContent!.match(/\d+/g)!.map(Number);
  for (const d of String(a + b)) [...root.querySelectorAll<HTMLButtonElement>('.gu-key')].find(k => k.textContent === d)!.click();
  root.querySelector<HTMLButtonElement>('.gu-ok')!.click();
  return { root, saved };
}

describe('the grown-ups "Music" choice', () => {
  test('offers Off, Quiet and Normal, with Quiet chosen, and applies at once', () => {
    const { root, saved } = open();
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('.gu-music .gu-opt')];
    expect(buttons.map(b => b.textContent)).toEqual(['Off', 'Quiet', 'Normal']);
    expect(buttons.map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    buttons[0].click();
    expect(saved).toEqual(['off']);
    expect(localStorage.getItem(MUSIC_SETTING_KEY)).toBe('{"v":1,"setting":"off"}');
    expect(buttons.map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
  });

  test('Reset progress leaves it', () => {
    expect([...ALL_SAVE_KEYS, ...transferResetKeys()]).not.toContain(MUSIC_SETTING_KEY);
    localStorage.setItem(MUSIC_SETTING_KEY, '{"v":1,"setting":"normal"}');
    let reloaded = 0;
    const { root } = open(() => reloaded++);
    const button = (label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === label)!;
    button('Reset progress').click();
    button('Yes, reset everything').click();
    expect(reloaded).toBe(1);
    expect(localStorage.getItem(MUSIC_SETTING_KEY)).toBe('{"v":1,"setting":"normal"}');
  });
});
