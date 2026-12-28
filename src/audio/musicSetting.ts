/**
 * The grown-ups' "Music" choice, a tablet setting like the view distance: NOT part of the saved game,
 * and "Reset progress" leaves it.
 */
export const MUSIC_SETTINGS = ['off', 'quiet', 'normal'] as const;
export type MusicSetting = (typeof MUSIC_SETTINGS)[number];
export const MUSIC_SETTING_KEY = 'blockpals.music.v1';

/** The stored choice; a missing, damaged, wrong-version or unknown value, or blocked storage, reads as 'quiet'. */
export function loadMusicSetting(storage: Storage | null): MusicSetting {
  try {
    const raw = storage?.getItem(MUSIC_SETTING_KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (value && typeof value === 'object') {
      const v = value as { v?: unknown; setting?: unknown };
      if (v.v === 1 && (MUSIC_SETTINGS as readonly unknown[]).includes(v.setting)) return v.setting as MusicSetting;
    }
  } catch {
    // Blocked storage or a damaged value: Quiet.
  }
  return 'quiet';
}

export function saveMusicSetting(storage: Storage | null, s: MusicSetting): void {
  if (!MUSIC_SETTINGS.includes(s)) return;
  try {
    storage?.setItem(MUSIC_SETTING_KEY, JSON.stringify({ v: 1, setting: s }));
  } catch {
    // The choice still applies for this session when storage is blocked or full.
  }
}
