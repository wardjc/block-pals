import { describe, expect, it, vi } from 'vitest';
import { NEWS, type NewsEntry } from '../../src/content/news';
import { markNewsSeen, NEWS_KEY, pendingNews } from '../../src/core/news';

const news: NewsEntry[] = [
  { id: 'two', icon: '🦕', title: 'Two', line: 'The second thing.' },
  { id: 'one', icon: '⭐', title: 'One', line: 'The first thing.' },
];
const store = (seed: Record<string, string> = {}) => {
  const m = new Map(Object.entries(seed));
  return { getItem: vi.fn((k: string) => m.get(k) ?? null), setItem: vi.fn((k: string, v: string) => { m.set(k, v); }), m };
};

describe('what is new', () => {
  it('a returning player gets only the newest entry, until it is marked seen', () => {
    const s = store();
    expect(pendingNews(s, true, news)).toBe(news[0]);
    expect(s.setItem).not.toHaveBeenCalled();
    expect(markNewsSeen(s, 'two')).toBe(true);
    expect(pendingNews(s, true, news)).toBeNull();
  });
  it('an older seen id shows the newest again', () => {
    expect(pendingNews(store({ [NEWS_KEY]: 'one' }), true, news)).toBe(news[0]);
  });
  it('a brand new player sees nothing and is marked up to date', () => {
    const s = store();
    expect(pendingNews(s, false, news)).toBeNull();
    expect([...s.m]).toEqual([[NEWS_KEY, 'two']]);
  });
  it('no news, no storage or broken storage: nothing, and nothing thrown', () => {
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
    expect(pendingNews(store(), true, [])).toBeNull();
    expect(pendingNews(null, true, news)).toBeNull();
    expect(pendingNews(broken, true, news)).toBeNull();
    expect(pendingNews(broken, false, news)).toBeNull();
    expect(markNewsSeen(broken, 'two')).toBe(false);
    expect(markNewsSeen(null, 'two')).toBe(false);
  });
  it('its key is its own, never a world save', () => {
    expect(NEWS_KEY).toBe('blockpals.news.v1');
  });
  it('the real list has unique ids, the dinosaur town first, and short plain words', () => {
    expect(new Set(NEWS.map(n => n.id)).size).toBe(NEWS.length);
    expect(NEWS[NEWS.length - 1].id).toBe('dino-town');
    for (const n of NEWS) {
      expect(n.title.split(/\s+/).length).toBeLessThanOrEqual(3);
      expect(n.line.split(/\s+/).length).toBeLessThanOrEqual(12);
      expect(n.icon).toBeTruthy();
    }
  });
});
