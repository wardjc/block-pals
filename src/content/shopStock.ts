/**
 * Every shop price, in the one table. Stacks go by their game name (BLOCKS / ITEMS `name`) and this
 * file imports nothing, so the voice exporter can run it as it is. `say` is how the shopkeeper
 * speaks of one deal. A sale ("sells") is goods for his coins; a "buys" row is coins for his goods.
 */
export type ShopId = 'bramble' | 'pebble';

export interface StockRow { name: string; n: number; price: number; say: string }

const set = (name: string, price: number, say: string): StockRow => ({ name, n: 4, price, say });
const ten = (name: string, say: string): StockRow => ({ name, n: 10, price: 1, say });
const one = (name: string, price: number, say: string): StockRow => ({ name, n: 1, price, say });

export const SHOP_STOCK: Record<ShopId, { sells: StockRow[]; buys: StockRow[] }> = {
  bramble: {
    sells: [one('bread', 2, 'Bread'), one('biscuit', 3, 'A biscuit'), one('cake', 6, 'Cake')],
    buys: [
      one('wheat', 1, 'wheat'), one('egg', 2, 'an egg'), one('milk', 2, 'milk'),
      one('apple', 1, 'an apple'), one('carrot', 1, 'a carrot'), one('potato', 1, 'a potato'),
    ],
  },
  pebble: {
    sells: [
      set('glass', 2, 'Four glass blocks'), set('bricks', 4, 'Four brick blocks'), set('lamp', 6, 'Four lamps'),
      set('white wool', 3, 'Four white wool blocks'), set('red wool', 4, 'Four red wool blocks'),
      set('blue wool', 4, 'Four blue wool blocks'), set('yellow wool', 4, 'Four yellow wool blocks'),
    ],
    buys: [
      ten('dirt', 'ten dirt blocks'), ten('sand', 'ten sand blocks'), ten('stone', 'ten stone blocks'),
      ten('wood', 'ten wood blocks'), ten('planks', 'ten planks'),
    ],
  },
};
