// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { Inventory } from '../../src/core/inventory';
import { ItemId, type StackId } from '../../src/core/items';
import { SHOP_IDS, SHOPS } from '../../src/core/shops';
import { SHOP_GIFT_LINE, SHOP_LINES, shopTexts } from '../../src/content/shopWords';
import { spokenLines } from '../../src/content/spoken';
import { ShopScreen } from '../../src/ui/shop';

let step = 1000;
function setup(...stacks: Array<[StackId, number]>) {
  const inv = new Inventory();
  for (const [id, n] of stacks) inv.add(id, n);
  const said: string[] = [];
  const counts = { saves: 0 };
  let t = 0;
  document.body.replaceChildren();
  const screen = new ShopScreen(document.body, {
    inventory: inv, save: () => { counts.saves++; }, iconFor: id => `data:,${id}`,
    say: (_shop, text) => said.push(text), onOpenChange: () => {}, now: () => (t += step),
  });
  const cards = () => [...screen.element.querySelectorAll<HTMLElement>('.shop-card')].map(c => Number(c.dataset.id));
  const tick = () => screen.element.querySelector<HTMLButtonElement>('.shop-tick');
  return { screen, inv, said, counts, cards, tick };
}

describe('the shop screen', () => {
  it('one tap says the price and buys nothing; the tick buys and saves at once', () => {
    const s = setup([ItemId.Coin, 8]);
    s.screen.open('bramble');
    s.screen.pick(ItemId.Cake);
    expect(s.said.at(-1)).toBe('Cake costs six coins.');
    expect([s.inv.count(ItemId.Cake), s.counts.saves]).toEqual([0, 0]);
    s.tick()!.click();
    expect([s.inv.count(ItemId.Cake), s.inv.count(ItemId.Coin), s.counts.saves]).toEqual([1, 2, 1]);
    expect(s.said.at(-1)).toBe(SHOP_LINES.bramble.bought);
    expect(s.tick()).toBeNull(); // the next purchase needs a card again
  });
  it('a quick double press on the pad picks a card but never pays', () => {
    const s = setup([ItemId.Coin, 8]);
    s.screen.open('bramble');
    s.screen.padInput([0, 0], ['collect']);
    step = 30;
    try {
      s.screen.padInput([0, 0], ['collect']);
      expect(s.inv.count(ItemId.Coin)).toBe(8);
      expect(s.tick()).not.toBeNull();
    } finally { step = 1000; }
    s.screen.padInput([0, 0], ['collect']);
    expect(s.inv.count(ItemId.Coin)).toBe(6);
  });
  it('Escape still closes the shop after a trade', () => {
    const s = setup([ItemId.Coin, 8]);
    s.screen.open('bramble');
    s.screen.pick(ItemId.Bread);
    s.tick()!.focus();
    s.tick()!.click();
    expect(s.screen.element.contains(document.activeElement)).toBe(true);
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(s.screen.isOpen).toBe(false);
  });
  it('too few coins: nothing changes and it shows how many more', () => {
    const s = setup([ItemId.Coin, 2]);
    s.screen.open('bramble');
    s.screen.pick(ItemId.Cake);
    s.tick()!.click();
    expect([s.inv.count(ItemId.Coin), s.counts.saves]).toEqual([2, 0]);
    expect(s.said.at(-1)).toBe('You need four more coins for that.');
    expect(s.screen.element.querySelector('.shop-short .wiz-digit')!.textContent).toBe('4');
  });
  it('the sell side only has what he has enough of, and opens first when he cannot buy', () => {
    const s = setup([BlockId.Dirt, 9], [BlockId.Sand, 10]);
    s.screen.open('pebble');
    expect(s.screen.currentSide).toBe('sell');
    expect(s.cards()).toEqual([BlockId.Sand]);
    s.screen.pick(BlockId.Sand);
    s.tick()!.click();
    expect([s.inv.count(BlockId.Sand), s.inv.count(ItemId.Coin)]).toEqual([0, 1]);
    expect(s.cards()).toEqual([]);
    expect(s.screen.element.querySelector('.shop-empty')).not.toBeNull();
  });
  it('says the gift instead of asking, repeats it, and the pad can pick and tick', () => {
    const s = setup([ItemId.Coin, 3]);
    s.screen.open('bramble', true);
    expect(s.said).toEqual([SHOP_GIFT_LINE]);
    s.screen.element.querySelector<HTMLButtonElement>('.shop-speak')!.click();
    expect(s.said).toEqual([SHOP_GIFT_LINE, SHOP_GIFT_LINE]);
    s.screen.padInput([0, 0], ['collect']); // the first card
    s.screen.padInput([0, 0], ['collect']); // the tick
    expect(s.inv.count(SHOPS.bramble.sells[0].id)).toBe(1);
    s.screen.padInput([0, 0], ['place']);
    expect(s.screen.isOpen).toBe(false);
  });
});

describe('the shopkeepers\' words', () => {
  it('every line is short, British, cheer-free and recorded in the shopkeeper\'s own voice', () => {
    for (const shop of SHOP_IDS) {
      const texts = shopTexts(shop);
      expect(new Set(texts).size).toBe(texts.length);
      for (const l of texts) {
        expect(l.split(/\s+/).length, l).toBeLessThanOrEqual(12);
        expect(l).not.toMatch(/\b(ooh+|hmm+|mmm+|aww+|ta-?da|hup|whee+|yay|hooray|yum+|tap|click|touch|color)\b|\d|undefined/i);
        expect(spokenLines()[shop]).toContain(l);
      }
    }
  });
});
