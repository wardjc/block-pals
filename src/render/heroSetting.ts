import type { HeroId } from './variants';

export const HERO_KEY = 'blockpals.hero.v1';

export function loadHero(storage: Storage | null): HeroId | null {
  try {
    const id = storage?.getItem(HERO_KEY);
    if (id === 'A' || id === 'B' || id === 'C') return id;
  } catch {
    // The picker is still available if storage is blocked.
  }
  return null;
}

export function saveHero(storage: Storage | null, id: HeroId): void {
  try {
    storage?.setItem(HERO_KEY, id);
  } catch {
    // The choice still applies for this session.
  }
}
