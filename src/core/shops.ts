import { SHOP_STOCK, type ShopId, type StockRow } from '../content/shopStock';
import { BLOCKS } from './blocks';
import { ITEMS, type StackId } from './items';

export type { ShopId } from '../content/shopStock';

/** One row of the price table with its stack id: `n` of `id` for `price` coins. */
export interface Deal extends StockRow { id: StackId }

const IDS = new Map<string, StackId>([...Object.values(BLOCKS), ...Object.values(ITEMS)].map(d => [d.name, d.id]));
const deal = (row: StockRow): Deal => {
  const id = IDS.get(row.name);
  if (id === undefined) throw new Error(`no stack called ${row.name}`);
  return { ...row, id };
};

export const SHOP_IDS: readonly ShopId[] = ['bramble', 'pebble'];

export const SHOPS: Record<ShopId, { sells: Deal[]; buys: Deal[] }> = {
  bramble: { sells: SHOP_STOCK.bramble.sells.map(deal), buys: SHOP_STOCK.bramble.buys.map(deal) },
  pebble: { sells: SHOP_STOCK.pebble.sells.map(deal), buys: SHOP_STOCK.pebble.buys.map(deal) },
};
