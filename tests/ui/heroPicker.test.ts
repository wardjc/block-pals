// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { HERO_KEY, loadHero, saveHero } from '../../src/render/heroSetting';
import { HERO_IDS, type HeroId } from '../../src/render/variants';
import { HeroPicker } from '../../src/ui/heroPicker';

it('opens all six portraits and moves along the grid with keyboard and pad', () => {
  const background = document.createElement('div');
  document.body.append(background);
  const chosen: HeroId[] = [];
  const picker = new HeroPicker([background], id => 'portrait-' + id, id => chosen.push(id), () => {});
  const key = (key: string, shiftKey = false) => window.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey }));
  const cards = [...document.querySelectorAll('.hero-card')];
  const highlighted = () => cards.findIndex(card => card.classList.contains('is-selected'));

  picker.open('A');
  expect(background.inert).toBe(true);
  expect(cards.map(card => card.querySelector('img')?.getAttribute('src'))).toEqual(HERO_IDS.map(id => 'portrait-' + id));
  key('ArrowRight');
  expect(highlighted()).toBe(1);
  key('ArrowDown');
  expect(highlighted()).toBe(4);
  key('ArrowUp');
  expect(highlighted()).toBe(1);
  key('Tab', true);
  expect(highlighted()).toBe(0);
  key('ArrowLeft');
  expect(highlighted()).toBe(2);

  picker.padInput({ x: 0, y: 1, confirm: false });
  expect(document.activeElement).toBe(cards[5]);
  picker.padInput({ x: 0, y: 0, confirm: true });
  expect(chosen).toEqual(['F']);
  expect(picker.isOpen).toBe(false);
  expect(background.inert).toBe(false);

  picker.open('F');
  expect(document.activeElement).toBe(cards[5]);
  picker.padInput({ x: 1, y: 0, confirm: false });
  key('Enter');
  expect(chosen).toEqual(['F', 'D']);
});

it('round-trips all six choices under the existing storage key', () => {
  expect(HERO_KEY).toBe('blockpals.hero.v1');
  for (const id of HERO_IDS) {
    saveHero(localStorage, id);
    expect(localStorage.getItem(HERO_KEY)).toBe(id);
    expect(loadHero(localStorage)).toBe(id);
  }
  localStorage.setItem(HERO_KEY, 'G');
  expect(loadHero(localStorage)).toBeNull();
  localStorage.removeItem(HERO_KEY);
  expect(loadHero(localStorage)).toBeNull();
});
