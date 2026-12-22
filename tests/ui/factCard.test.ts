// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { BlockId } from '../../src/core/blocks';
import { ItemId, stackName, type StackId } from '../../src/core/items';
import { FACTS, factSpeech } from '../../src/content/facts';
import { BagTray } from '../../src/ui/bag';
import { allowFactSpeech } from '../../src/game/speechPolicy';

const stacks: Array<{ id: StackId; count: number }> = [
  { id: BlockId.Wood, count: 5 }, { id: BlockId.Sand, count: 3 }, { id: ItemId.Egg, count: 2 },
];
function make(list = stacks, current: StackId | 'hand' = 'hand') {
  document.body.replaceChildren();
  const root = document.createElement('div');
  document.body.appendChild(root);
  const said: string[] = [];
  const stopped: string[] = [];
  const log = { selected: [] as StackId[], open: [] as boolean[] };
  const bag = new BagTray(root, {
    stacks: () => list, iconFor: id => `tile-${id}`, select: id => log.selected.push(id),
    onOpenChange: o => log.open.push(o), current: () => current, now: () => 1000,
    speech: { say: t => said.push(t), stop: t => stopped.push(t) },
  });
  return { root, bag, said, stopped, log };
}
const find = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('.bag-find')!;
const card = (root: HTMLElement) => root.querySelector<HTMLElement>('.fact-card')!;
const name = (root: HTMLElement) => root.querySelector('.fact-name')!.textContent;
const btn = (root: HTMLElement, label: string) => root.querySelector<HTMLButtonElement>(`.fact-card [aria-label="${label}"]`)!;
const line = (id: number) => factSpeech(FACTS[stackName(id as StackId)]);

describe('the Find out card', () => {
  let t: ReturnType<typeof make>;
  beforeEach(() => { t = make(stacks, BlockId.Sand); });

  test('a big magnifying glass in the header, hidden when the bag is empty', () => {
    t.bag.open();
    expect(find(t.root).getAttribute('aria-label')).toBe('Find out');
    expect(find(t.root).hidden).toBe(false);
    expect(find(t.root).querySelector('svg')).not.toBeNull();
    const e = make([], 'hand');
    e.bag.open();
    expect(find(e.root).hidden).toBe(true);
  });

  test('opens on the stack he holds and speaks it; the hand shows the first stack', () => {
    t.bag.open();
    find(t.root).click();
    expect(card(t.root).hidden).toBe(false);
    expect(name(t.root)).toBe('Sand');
    expect(t.root.querySelector('.fact-text')!.textContent).toBe(FACTS.sand.fact);
    expect(t.root.querySelector('.fact-pic')).not.toBeNull();
    expect(t.said).toEqual([line(BlockId.Sand)]);
    const h = make(stacks, 'hand');
    h.bag.open();
    find(h.root).click();
    expect(name(h.root)).toBe('Wood');
  });

  test('next and back go round the whole bag, each speaking and stopping the last', () => {
    t.bag.open();
    find(t.root).click();
    btn(t.root, 'Next').click();
    expect(name(t.root)).toBe('Egg');
    btn(t.root, 'Next').click();
    expect(name(t.root)).toBe('Wood');
    btn(t.root, 'Back').click();
    expect(name(t.root)).toBe('Egg');
    expect(t.said).toEqual([line(BlockId.Sand), line(ItemId.Egg), line(BlockId.Wood), line(ItemId.Egg)]);
    expect(t.stopped).toEqual([line(BlockId.Sand), line(ItemId.Egg), line(BlockId.Wood)]);
  });

  test('the speaker repeats the words', () => {
    t.bag.open();
    find(t.root).click();
    btn(t.root, 'Hear again').click();
    expect(t.said).toEqual([line(BlockId.Sand), line(BlockId.Sand)]);
  });

  test('close returns to the backpack and stops the speech; the bag stays open and nothing is selected', () => {
    t.bag.open();
    find(t.root).click();
    btn(t.root, 'Close').click();
    expect(card(t.root).hidden).toBe(true);
    expect(t.bag.isOpen).toBe(true);
    expect(t.stopped).toEqual([line(BlockId.Sand)]);
    expect(t.log.selected).toEqual([]);
    expect(t.log.open).toEqual([true]);
  });

  test('keyboard: arrows move, Escape closes the card first and the bag second', () => {
    t.bag.open();
    find(t.root).click();
    card(t.root).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(name(t.root)).toBe('Egg');
    card(t.root).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(name(t.root)).toBe('Sand');
    card(t.root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(card(t.root).hidden).toBe(true);
    expect(t.bag.isOpen).toBe(true);
    t.root.querySelector('.bag-tray')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(t.bag.isOpen).toBe(false);
  });

  test('pad: the stick moves, collect repeats, place goes back to the backpack', () => {
    t.bag.open();
    find(t.root).click();
    t.bag.padInput([1, 0], []);
    t.bag.padInput([1, 0], []); // held
    expect(name(t.root)).toBe('Egg');
    t.bag.padInput([0, 0], []);
    t.bag.padInput([-1, 0], []);
    expect(name(t.root)).toBe('Sand');
    t.bag.padInput([0, 0], ['collect']);
    expect(t.said.at(-1)).toBe(line(BlockId.Sand));
    expect(t.said).toHaveLength(4);
    t.bag.padInput([0, 0], ['place']);
    expect(card(t.root).hidden).toBe(true);
    expect(t.bag.isOpen).toBe(true);
  });

  test('closing the whole bag also closes the card and stops the speech', () => {
    t.bag.open();
    find(t.root).click();
    t.bag.close();
    expect(card(t.root).hidden).toBe(true);
    expect(t.stopped).toEqual([line(BlockId.Sand)]);
    t.bag.open();
    expect(card(t.root).hidden).toBe(true);
  });

  test('tapping a stack still selects it exactly as before', () => {
    t.bag.open();
    t.root.querySelector<HTMLElement>('.bag-stack[data-stack="' + BlockId.Wood + '"]')!.click();
    expect(t.log.selected).toEqual([BlockId.Wood]);
    expect(t.bag.isOpen).toBe(false);
  });

  test('one stack: arrows are switched off but nothing breaks', () => {
    const one = make([{ id: ItemId.Milk, count: 1 }], ItemId.Milk);
    one.bag.open();
    find(one.root).click();
    expect(btn(one.root, 'Next').disabled).toBe(true);
    btn(one.root, 'Next').click();
    expect(name(one.root)).toBe('Milk');
  });

  test('all card targets are at least 88 px', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    for (const sel of ['.bag-find', '.fact-btn']) {
      const body = css.match(new RegExp(`\\n${sel.replace('.', '\\.')} \\{([^}]*)\\}`))![1];
      expect(Number(body.match(/width: (\d+)px/)![1])).toBeGreaterThanOrEqual(88);
      expect(Number(body.match(/height: (\d+)px/)![1])).toBeGreaterThanOrEqual(88);
    }
  });
});

describe('who may speak a fact', () => {
  test('never over the break reminder, and never by the tablet voice while audio is locked', () => {
    expect(allowFactSpeech(true, false)).toBe(false);
    expect(allowFactSpeech(false, true)).toBe(false);
    expect(allowFactSpeech(false, false)).toBe(true);
  });
  test('speech deps are optional', () => {
    document.body.replaceChildren();
    const bag = new BagTray(document.body, { stacks: () => stacks, iconFor: () => '', select: vi.fn(), onOpenChange: () => {} });
    bag.open();
    document.querySelector<HTMLButtonElement>('.bag-find')!.click();
    expect(document.querySelector('.fact-name')!.textContent).toBe('Wood');
  });
});
