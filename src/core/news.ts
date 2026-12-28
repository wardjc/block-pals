import type { NewsEntry } from '../content/news';

/** Its own key: the news is never part of a world save. */
export const NEWS_KEY = 'blockpals.news.v1';

type NewsStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Remembers the last news seen. False when it could not be written. */
export function markNewsSeen(storage: NewsStorage | null, id: string): boolean {
  if (!storage) return false;
  try {
    storage.setItem(NEWS_KEY, id);
    return true;
  } catch {
    return false;
  }
}

/** The news to show, if any. A brand new player has nothing to catch up on, so is marked up to date. */
export function pendingNews(storage: NewsStorage | null, hadSave: boolean, news: readonly NewsEntry[]): NewsEntry | null {
  const newest = news[0];
  if (!newest || !storage) return null;
  if (!hadSave) {
    markNewsSeen(storage, newest.id);
    return null;
  }
  try {
    return storage.getItem(NEWS_KEY) === newest.id ? null : newest;
  } catch {
    return null;
  }
}
