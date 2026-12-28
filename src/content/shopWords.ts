import { SHOP_STOCK, type ShopId, type StockRow } from './shopStock.ts';

/** What Bramble and Captain Pebble say about their shops. British English, at most 12 words, no cheers. */

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const coins = (n: number): string => `${NUMBERS[n]} ${n === 1 ? 'coin' : 'coins'}`;

/** "Cake costs six coins." / "Four lamps cost six coins." */
export const priceLine = (row: StockRow): string => `${row.say} ${row.n === 1 ? 'costs' : 'cost'} ${coins(row.price)}.`;
/** "I pay two coins for an egg." */
export const payLine = (row: StockRow): string => `I pay ${coins(row.price)} for ${row.say}.`;
/** "You need three more coins for that." */
export const needLine = (short: number): string => `You need ${NUMBERS[short]} more ${short === 1 ? 'coin' : 'coins'} for that.`;

export interface ShopLines {
  /** Said once, the first time the shopkeeper greets him after shops arrived. */
  news: string;
  buyAsk: string;
  sellAsk: string;
  /** The sell side with nothing on it. */
  sellNone: string;
  bought: string;
  sold: string;
  bagFull: string;
  coinsFull: string;
}

export const SHOP_LINES: Record<ShopId, ShopLines> = {
  bramble: {
    news: 'My bakery is a shop now. Come and see.',
    buyAsk: 'What would you like from my bakery?',
    sellAsk: 'What food have you got for me?',
    sellNone: 'Bring me food from your farm, and I will pay.',
    bought: 'Here you are. Enjoy it, neighbour.',
    sold: 'Thank you, neighbour. Here are your coins.',
    bagFull: 'You have plenty of those already, neighbour.',
    coinsFull: 'You have lots of coins. Spend some first.',
  },
  pebble: {
    news: 'My shop is open now. Come and see, friend.',
    buyAsk: 'Which blocks would you like, friend?',
    sellAsk: 'Have you any spare blocks for me?',
    sellNone: 'Bring me ten spare blocks, and I will pay.',
    bought: 'Here you are, friend. Happy building.',
    sold: 'Thank you, friend. Here is your coin.',
    bagFull: 'You have plenty of those already, friend.',
    coinsFull: 'Your coins are full up. Spend some first, friend.',
  },
};

/** Bramble's gift when he has nothing to spend and nothing to sell. */
export const SHOP_GIFT_LINE = 'Here are three coins, just for you, neighbour.';

/** Every line one shopkeeper can speak about the shop. */
export function shopTexts(shop: ShopId): string[] {
  const stock = SHOP_STOCK[shop];
  const dearest = Math.max(...stock.sells.map(r => r.price));
  return [
    ...Object.values(SHOP_LINES[shop]),
    ...stock.sells.map(priceLine),
    ...stock.buys.map(payLine),
    ...Array.from({ length: dearest }, (_, i) => needLine(i + 1)),
    ...(shop === 'bramble' ? [SHOP_GIFT_LINE] : []),
  ];
}
