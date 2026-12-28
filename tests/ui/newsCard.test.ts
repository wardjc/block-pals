// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { NEWS_CALM_SECONDS, NewsCard } from '../../src/ui/newsCard';

const entry = { id: 'x', icon: '🦕', title: 'Dinosaur town', line: 'A town.' };
function make(seen = true) {
  document.body.replaceChildren();
  const deps = { onOpenChange: vi.fn(), say: vi.fn(), hush: vi.fn(), seen: vi.fn(() => seen) };
  const card = new NewsCard(document.body, deps);
  const el = document.querySelector<HTMLElement>('.news-card')!;
  const close = el.querySelector('button')!;
  return { card, deps, el, close };
}

describe('NewsCard', () => {
  it('waits for a calm stretch, and starts again when interrupted', () => {
    const { card, el } = make();
    card.offer(entry);
    card.update(NEWS_CALM_SECONDS * 0.9, true);
    card.update(1, false);
    card.update(NEWS_CALM_SECONDS * 0.9, true);
    expect(card.open).toBe(false);
    expect(el.hidden).toBe(true);
    card.update(NEWS_CALM_SECONDS * 0.2, true);
    expect(card.open).toBe(true);
  });
  it('shows the picture, title and line, remembers it, reads it aloud and focuses the close button', () => {
    const { card, deps, el, close } = make();
    card.offer(entry);
    card.update(5, true);
    expect(el.hidden).toBe(false);
    expect(el.textContent).toContain('🦕');
    expect(el.textContent).toContain('Dinosaur town');
    expect(el.textContent).toContain('A town.');
    expect(deps.seen).toHaveBeenCalledWith('x');
    expect(deps.say).toHaveBeenCalledWith('A town.');
    expect(deps.onOpenChange).toHaveBeenLastCalledWith(true);
    expect(document.activeElement).toBe(close);
  });
  it('closes by the button or Escape, hushes its own line and never comes back', () => {
    for (const shut of [(m: ReturnType<typeof make>) => m.close.click(),
      (m: ReturnType<typeof make>) => m.close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))]) {
      const m = make();
      m.card.offer(entry);
      m.card.update(5, true);
      shut(m);
      expect(m.card.open).toBe(false);
      expect(m.el.hidden).toBe(true);
      expect(m.deps.hush).toHaveBeenCalledWith('A town.');
      expect(m.deps.onOpenChange).toHaveBeenLastCalledWith(false);
      m.card.update(5, true);
      expect(m.card.open).toBe(false);
    }
  });
  it('a tap on the card stays on the card', () => {
    const { card, el } = make();
    const world = vi.fn();
    document.body.addEventListener('pointerdown', world);
    card.offer(entry);
    card.update(5, true);
    el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(world).not.toHaveBeenCalled();
    expect(card.open).toBe(true);
  });
  it('shows nothing with no entry, or when it cannot be remembered', () => {
    const none = make();
    none.card.offer(null);
    none.card.update(5, true);
    expect(none.card.open).toBe(false);
    const full = make(false);
    full.card.offer(entry);
    full.card.update(5, true);
    expect(full.card.open).toBe(false);
    expect(full.deps.say).not.toHaveBeenCalled();
  });
});
