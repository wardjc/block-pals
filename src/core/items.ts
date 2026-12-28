import { BLOCKS, BlockId, isCarriable } from './blocks';

/**
 * Things that are not blocks. Ids start at 100 so one number identifies anything in the bag and
 * no block id (all below 100) ever changes. 111 to 113 are the baked foods (114 to 119 stay spare).
 */
export enum ItemId {
  WheatSeed = 100,
  CarrotSeed,
  PotatoSeed,
  AppleSapling,
  Apple,
  Carrot,
  Potato,
  Wheat,
  Egg,
  Milk,
  Wool,
  /** Bought at the bakery. */
  Bread = 111,
  Cake = 112,
  Biscuit = 113,
  /** The three friendly weapons (grumps step). Never consumed, eaten, fed or placed. */
  BubbleBlaster = 120,
  MagicWand = 121,
  WaterSquirter = 122,
  /**
   * A shiny gem (spec 7f, 7g, 7h): dug from gem stone in the caves, found in treasure chests and,
   * later, left by cheered-up grumps. One stack, one id: the wizard takes it for his magic blocks.
   */
  Gem = 123,
  /** Shop money: an ordinary bag item. Only a purchase takes it; never placed, eaten, fed or planted. */
  Coin = 124,
  /** The bucket, empty and full: one thing with two faces (see bucket.ts). Never used up, sold, eaten, fed or placed. */
  Bucket = 125,
  FullBucket = 126,
}

/** A bag stack: a block or an item. */
export type StackId = BlockId | ItemId;

export interface ItemDef {
  id: ItemId;
  name: string;
  /** Picture (emoji, like bubbles and door signs). */
  icon: string;
  /** A small second picture, so each seed shows which crop it grows. */
  badge?: string;
  kind: 'seed' | 'food' | 'gift' | 'tool';
  edible: boolean;
  /** Set on the friendly weapons only. */
  weapon?: WeaponKind;
}

export type WeaponKind = 'bubble' | 'wand' | 'water';

const def = (id: ItemId, name: string, icon: string, kind: ItemDef['kind'], edible: boolean, badge?: string): ItemDef =>
  badge === undefined ? { id, name, icon, kind, edible } : { id, name, icon, badge, kind, edible };

const weapon = (id: ItemId, name: string, icon: string, kind: WeaponKind): ItemDef => ({ ...def(id, name, icon, 'tool', false), weapon: kind });

export const ITEMS: Record<ItemId, ItemDef> = {
  [ItemId.WheatSeed]: def(ItemId.WheatSeed, 'wheat seeds', '🌱', 'seed', false, '🌾'),
  [ItemId.CarrotSeed]: def(ItemId.CarrotSeed, 'carrot seeds', '🌱', 'seed', false, '🥕'),
  [ItemId.PotatoSeed]: def(ItemId.PotatoSeed, 'potato seeds', '🌱', 'seed', false, '🥔'),
  [ItemId.AppleSapling]: def(ItemId.AppleSapling, 'apple sapling', '🌳', 'seed', false, '🍎'),
  [ItemId.Apple]: def(ItemId.Apple, 'apple', '🍎', 'food', true),
  [ItemId.Carrot]: def(ItemId.Carrot, 'carrot', '🥕', 'food', true),
  [ItemId.Potato]: def(ItemId.Potato, 'potato', '🥔', 'food', true),
  [ItemId.Wheat]: def(ItemId.Wheat, 'wheat', '🌾', 'food', false),
  [ItemId.Egg]: def(ItemId.Egg, 'egg', '🥚', 'gift', false),
  [ItemId.Milk]: def(ItemId.Milk, 'milk', '🥛', 'food', true),
  [ItemId.Wool]: def(ItemId.Wool, 'wool', '🧶', 'gift', false),
  [ItemId.Bread]: def(ItemId.Bread, 'bread', '🍞', 'food', true),
  [ItemId.Cake]: def(ItemId.Cake, 'cake', '🍰', 'food', true),
  [ItemId.Biscuit]: def(ItemId.Biscuit, 'biscuit', '🍪', 'food', true),
  [ItemId.BubbleBlaster]: weapon(ItemId.BubbleBlaster, 'bubble blaster', '🫧', 'bubble'),
  [ItemId.MagicWand]: weapon(ItemId.MagicWand, 'magic wand', '🪄', 'wand'),
  [ItemId.WaterSquirter]: weapon(ItemId.WaterSquirter, 'water squirter', '💦', 'water'),
  [ItemId.Gem]: def(ItemId.Gem, 'gem', '💎', 'gift', false),
  [ItemId.Coin]: def(ItemId.Coin, 'coin', '🪙', 'gift', false),
  [ItemId.Bucket]: def(ItemId.Bucket, 'bucket', '🪣', 'tool', false),
  [ItemId.FullBucket]: def(ItemId.FullBucket, 'full bucket', '💧', 'tool', false),
};

export const isItemId = (n: number): n is ItemId => Number.isInteger(n) && Object.hasOwn(ITEMS, n);

/** A block that can be in the bag (not Air, Bedrock or a plant) or an item. */
export const isStackId = (n: number): n is StackId => isItemId(n) || isCarriable(n);

/** Accepted by every animal (seeds and milk are not feed). */
export const FEEDS: readonly ItemId[] = [ItemId.Apple, ItemId.Carrot, ItemId.Potato, ItemId.Wheat];

export const GIFT: Record<'chicken' | 'cow' | 'sheep' | 'pig', ItemId> = {
  chicken: ItemId.Egg,
  cow: ItemId.Milk,
  sheep: ItemId.Wool,
  pig: ItemId.Potato,
};

/** The three friendly weapons, in recipe order. */
export const WEAPONS: readonly ItemId[] = [ItemId.BubbleBlaster, ItemId.MagicWand, ItemId.WaterSquirter];

export const isWeapon = (id: number): id is ItemId => WEAPONS.includes(id as ItemId);

export const weaponKind = (id: ItemId): WeaponKind | null => ITEMS[id]?.weapon ?? null;

/** The word for a stack, for the few places that say it aloud. */
export function stackName(id: StackId): string {
  if (isItemId(id)) return ITEMS[id].name;
  return Object.hasOwn(BLOCKS, id) ? BLOCKS[id].name : '';
}
