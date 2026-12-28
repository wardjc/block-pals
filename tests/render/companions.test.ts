// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { COMPANION_IDS, makeCompanionModel } from '../../src/render/companions';
import { COMPANION_KEY, loadCompanion, saveCompanion } from '../../src/render/companionSetting';

it('has five companions, each with four trotting legs', () => {
  expect(COMPANION_IDS).toEqual(['pip', 'puppy', 'kitten', 'bunny', 'dino']);
  for (const id of COMPANION_IDS) expect(makeCompanionModel(id).userData.legs).toHaveLength(4);
});

it('keeps the choice under its own key, and anything else reads as Pip', () => {
  expect(COMPANION_KEY).toBe('blockpals.companion.v1');
  expect(loadCompanion(localStorage)).toBe('pip');
  for (const id of COMPANION_IDS) {
    saveCompanion(localStorage, id);
    expect(localStorage.getItem(COMPANION_KEY)).toBe(id);
    expect(loadCompanion(localStorage)).toBe(id);
  }
  localStorage.setItem(COMPANION_KEY, 'dragon');
  expect(loadCompanion(localStorage)).toBe('pip');
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } } as unknown as Storage;
  expect(loadCompanion(blocked)).toBe('pip');
  expect(() => saveCompanion(blocked, 'puppy')).not.toThrow();
  expect(loadCompanion(null)).toBe('pip');
});
