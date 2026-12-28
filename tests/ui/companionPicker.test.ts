// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { COMPANION_IDS, type CompanionId } from '../../src/render/companions';
import { CompanionPicker } from '../../src/ui/companionPicker';

it('shows five pictures and reaches every one with keys and pad, including the short second row', () => {
  const background = document.createElement('div');
  document.body.append(background);
  const chosen: CompanionId[] = [];
  const picker = new CompanionPicker([background], id => 'portrait-' + id, id => chosen.push(id), () => {});
  const key = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key }));
  const cards = [...document.querySelectorAll('.hero-card')];
  const highlighted = () => cards.findIndex(card => card.classList.contains('is-selected'));
  expect(document.querySelector('[role=dialog]')?.getAttribute('aria-label')).toBe('Choose a companion');

  picker.open('pip');
  expect(background.inert).toBe(true);
  expect(cards.map(card => card.querySelector('img')?.getAttribute('src'))).toEqual(COMPANION_IDS.map(id => 'portrait-' + id));
  key('ArrowRight');
  key('ArrowRight');
  expect(highlighted()).toBe(2);
  key('ArrowDown'); // no third picture below: the nearest one
  expect(highlighted()).toBe(4);
  key('ArrowRight'); // wraps within the two
  expect(highlighted()).toBe(3);
  key('ArrowUp');
  expect(highlighted()).toBe(0);
  picker.padInput({ x: 0, y: -1, confirm: false });
  expect(highlighted()).toBe(3);
  picker.padInput({ x: 0, y: 0, confirm: true });
  expect(chosen).toEqual(['bunny']);
  expect(picker.isOpen).toBe(false);
  expect(background.inert).toBe(false);
  picker.open('dino');
  expect(document.activeElement).toBe(cards[4]);
  (cards[1] as HTMLButtonElement).click();
  expect(chosen).toEqual(['bunny', 'puppy']);
  picker.dispose();
});
