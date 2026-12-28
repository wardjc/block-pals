import { describe, expect, it } from 'vitest';
import { loadMusicSetting, saveMusicSetting, MUSIC_SETTING_KEY, MUSIC_SETTINGS } from '../../src/audio/musicSetting';

const store = (): Storage => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    clear: () => m.clear(),
  };
};
const blocked = {
  getItem: () => { throw new Error('blocked'); },
  setItem: () => { throw new Error('blocked'); },
} as unknown as Storage;

describe('the stored music setting (blockpals.music.v1)', () => {
  it('is its own key, never a save key', () => {
    expect(MUSIC_SETTING_KEY).toBe('blockpals.music.v1');
    expect([...MUSIC_SETTINGS]).toEqual(['off', 'quiet', 'normal']);
  });

  it('reads as quiet when missing, damaged, unknown, the wrong version or blocked', () => {
    const s = store();
    expect(loadMusicSetting(s)).toBe('quiet');
    for (const raw of ['{', 'null', '"off"', '[]', '{"v":2,"setting":"off"}', '{"v":1,"setting":"loud"}', '{"v":1}', '{"setting":"off"}']) {
      s.setItem(MUSIC_SETTING_KEY, raw);
      expect(loadMusicSetting(s), raw).toBe('quiet');
    }
    expect(loadMusicSetting(null)).toBe('quiet');
    expect(loadMusicSetting(blocked)).toBe('quiet');
  });

  it('round-trips, writes only its own key, and survives blocked storage', () => {
    const s = store();
    for (const v of MUSIC_SETTINGS) {
      saveMusicSetting(s, v);
      expect(loadMusicSetting(s)).toBe(v);
    }
    expect(s.length).toBe(1);
    expect(() => saveMusicSetting(blocked, 'off')).not.toThrow();
    saveMusicSetting(s, 'loud' as never);
    expect(loadMusicSetting(s)).toBe('normal');
  });
});
