import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { Inventory, MAX_STACK } from '../../src/core/inventory';
import { FEEDS, ITEMS, ItemId, isItemId, type StackId } from '../../src/core/items';
import { RECIPES } from '../../src/core/recipes';
import { SHOPS, SHOP_IDS } from '../../src/core/shops';
import { COIN, GIFT_COINS, GIFT_EVERY_SECONDS, ShopGift, buy, hasSomethingToSell, sell, sellable } from '../../src/game/shopTrade';

const bagOf = (...stacks: Array<[StackId, number]>): Inventory => {
  const inv = new Inventory();
  for (const [id, n] of stacks) inv.add(id, n);
  return inv;
};
const snapshot = (inv: Inventory): string => JSON.stringify([inv.toJSON(), inv.itemsToJSON()]);
const price = (side: 'sells' | 'buys', shop: 'bramble' | 'pebble', id: StackId) => SHOPS[shop][side].find(d => d.id === id)!;

describe('the price table', () => {
  it('the bakery sells bread 2, biscuit 3, cake 6 and buys food', () => {
    expect(SHOPS.bramble.sells.map(d => [d.id, d.n, d.price])).toEqual([
      [ItemId.Bread, 1, 2], [ItemId.Biscuit, 1, 3], [ItemId.Cake, 1, 6],
    ]);
    expect(SHOPS.bramble.buys.map(d => [d.id, d.n, d.price])).toEqual([
      [ItemId.Wheat, 1, 1], [ItemId.Egg, 1, 2], [ItemId.Milk, 1, 2], [ItemId.Apple, 1, 1], [ItemId.Carrot, 1, 1], [ItemId.Potato, 1, 1],
    ]);
  });
  it('the block shop sells sets of 4 and buys plain blocks in tens for 1 coin', () => {
    expect(SHOPS.pebble.sells.map(d => d.id)).toEqual([BlockId.Glass, BlockId.Bricks, BlockId.Lamp,
      BlockId.WoolWhite, BlockId.WoolRed, BlockId.WoolBlue, BlockId.WoolYellow]);
    for (const d of SHOPS.pebble.sells) {
      expect(d.n).toBe(4);
      expect(d.price).toBeGreaterThanOrEqual(2);
      expect(d.price).toBeLessThanOrEqual(8);
    }
    expect(SHOPS.pebble.buys.map(d => [d.id, d.n, d.price])).toEqual(
      [BlockId.Dirt, BlockId.Sand, BlockId.Stone, BlockId.Wood, BlockId.Planks].map(id => [id, 10, 1]));
  });
  it('every price is a whole number from 1 to 20', () => {
    for (const shop of SHOP_IDS) for (const d of [...SHOPS[shop].sells, ...SHOPS[shop].buys]) {
      expect(Number.isInteger(d.price) && d.price >= 1 && d.price <= 20, `${shop} ${d.id}`).toBe(true);
      expect(Number.isInteger(d.n) && d.n >= 1 && d.n <= 20).toBe(true);
    }
  });
  it('no shop ever buys gems, seeds, saplings, weapons, wool, magic, star or dinosaur blocks, or diamonds', () => {
    const bought = SHOP_IDS.flatMap(s => SHOPS[s].buys.map(d => d.id));
    const allowed: StackId[] = [ItemId.Wheat, ItemId.Egg, ItemId.Milk, ItemId.Apple, ItemId.Carrot, ItemId.Potato,
      BlockId.Dirt, BlockId.Sand, BlockId.Stone, BlockId.Wood, BlockId.Planks];
    expect([...bought].sort((a, b) => a - b)).toEqual([...allowed].sort((a, b) => a - b));
    for (const id of bought) if (isItemId(id)) expect(['seed', 'tool']).not.toContain(ITEMS[id].kind);
  });
});

describe('no free coins', () => {
  const sold = SHOP_IDS.flatMap(s => SHOPS[s].sells.map(d => d.id));
  const bought = new Set(SHOP_IDS.flatMap(s => SHOPS[s].buys.map(d => d.id)));
  it('nothing bought with coins, or crafted from it, can ever be sold back (any mix, the real recipes)', () => {
    // Everything that can contain something from a shop: what shops sell, then any recipe using any of it.
    const tainted = new Set<StackId>(sold);
    for (let grew = true; grew;) {
      grew = false;
      for (const r of RECIPES) {
        if (!tainted.has(r.output.id) && r.inputs.some(i => tainted.has(i.id))) { tainted.add(r.output.id); grew = true; }
      }
    }
    expect([...tainted].filter(id => bought.has(id))).toEqual([]);
    expect(tainted.has(COIN)).toBe(false);
  });
  it('what is bought feeds no animal, so it cannot come back as an egg, milk or a potato', () => {
    for (const id of sold) expect(FEEDS).not.toContain(id);
  });
  it('coins are never a recipe input or output', () => {
    for (const r of RECIPES) {
      expect(r.output.id).not.toBe(COIN);
      expect(r.inputs.map(i => i.id)).not.toContain(COIN);
    }
  });
});

describe('buying', () => {
  it('takes the coins and gives the goods', () => {
    const inv = bagOf([COIN, 7]);
    expect(buy(inv, price('sells', 'bramble', ItemId.Cake))).toEqual({ ok: true });
    expect([inv.count(COIN), inv.count(ItemId.Cake)]).toEqual([1, 1]);
    const blocks = bagOf([COIN, 20]);
    const glass = price('sells', 'pebble', BlockId.Glass);
    expect(buy(blocks, glass)).toEqual({ ok: true });
    expect([blocks.count(COIN), blocks.count(BlockId.Glass)]).toEqual([20 - glass.price, 4]);
  });
  it('with too few coins nothing changes, and it says how many more', () => {
    const inv = bagOf([COIN, 2]);
    const before = snapshot(inv);
    expect(buy(inv, price('sells', 'bramble', ItemId.Cake))).toEqual({ ok: false, why: 'needCoins', short: 4 });
    expect(snapshot(inv)).toBe(before);
  });
  it('if the goods would pass 99 nothing changes', () => {
    const inv = bagOf([COIN, 50], [BlockId.Glass, MAX_STACK - 3]);
    const before = snapshot(inv);
    expect(buy(inv, price('sells', 'pebble', BlockId.Glass))).toEqual({ ok: false, why: 'bagFull' });
    expect(snapshot(inv)).toBe(before);
  });
});

describe('selling', () => {
  it('takes exactly the goods and gives the coins', () => {
    const inv = bagOf([BlockId.Dirt, 25]);
    expect(sell(inv, price('buys', 'pebble', BlockId.Dirt))).toEqual({ ok: true });
    expect([inv.count(BlockId.Dirt), inv.count(COIN)]).toEqual([15, 1]);
  });
  it('with fewer than the price asks nothing changes', () => {
    const inv = bagOf([BlockId.Dirt, 9]);
    const before = snapshot(inv);
    expect(sell(inv, price('buys', 'pebble', BlockId.Dirt))).toEqual({ ok: false, why: 'needGoods' });
    expect(snapshot(inv)).toBe(before);
  });
  it('if coins would pass 99 nothing changes', () => {
    const inv = bagOf([COIN, 98], [ItemId.Egg, 3]);
    const before = snapshot(inv);
    expect(sell(inv, price('buys', 'bramble', ItemId.Egg))).toEqual({ ok: false, why: 'coinsFull' });
    expect(snapshot(inv)).toBe(before);
  });
  it('only offers what he has enough of', () => {
    const inv = bagOf([BlockId.Dirt, 9], [BlockId.Sand, 10], [ItemId.Egg, 1], [ItemId.Gem, 30]);
    expect(sellable(inv, 'pebble').map(d => d.id)).toEqual([BlockId.Sand]);
    expect(sellable(inv, 'bramble').map(d => d.id)).toEqual([ItemId.Egg]);
    expect(hasSomethingToSell(bagOf([ItemId.Gem, 30], [BlockId.Dirt, 9]))).toBe(false);
  });
});

describe('never stuck', () => {
  it('gives 3 coins with fewer than 2 and nothing to sell, at most once in ten minutes of play', () => {
    const gift = new ShopGift();
    const inv = bagOf([COIN, 1]);
    expect(GIFT_COINS).toBe(3);
    expect(GIFT_EVERY_SECONDS).toBe(600);
    expect(gift.claim(inv)).toBe(true);
    expect(inv.count(COIN)).toBe(4);
    inv.remove(COIN, 4);
    gift.tick(599);
    expect(gift.claim(inv)).toBe(false);
    expect(inv.count(COIN)).toBe(0);
    gift.tick(1);
    expect(gift.claim(inv)).toBe(true);
    expect(inv.count(COIN)).toBe(3);
  });
  it('nothing for 2 coins or anything sellable, and that does not use up the clock', () => {
    const gift = new ShopGift();
    expect(gift.claim(bagOf([COIN, 2]))).toBe(false);
    expect(gift.claim(bagOf([ItemId.Carrot, 1]))).toBe(false);
    expect(gift.claim(bagOf([BlockId.Planks, 10]))).toBe(false);
    expect(gift.claim(bagOf())).toBe(true);
  });
});
