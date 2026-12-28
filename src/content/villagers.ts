import type { HouseId } from '../core/houses';

export type HomeVillagerId = 'bramble' | 'pebble' | 'fern' | 'willow';
export type TownsfolkId = 'mossy' | 'dot' | 'biscuit' | 'nan';
export type VillagerId = HomeVillagerId | TownsfolkId;
/** Which pre-generated voice speaks (tools/voice/voices.json). */
export type Speaker = 'bramble' | 'pebble' | 'fern' | 'granny' | 'wizard';

export interface VillagerDef<Id extends VillagerId = VillagerId> {
  id: Id;
  name: string;
  house: HouseId;
  /** The picture shown in the speech bubble and over the door. */
  icon: string;
  /** The one funny thing about them (also drives the model). */
  feature: string;
  speaker: Speaker;
  /** Data only for now: used for friendship in a later step. Nothing reads it yet. */
  favourite: 'cake' | 'carrot' | 'biscuit' | 'apple';
}

/** Original characters. One per village house, in house order. */
export const VILLAGERS: VillagerDef<HomeVillagerId>[] = [
  { id: 'bramble', name: 'Bramble the Baker', house: 'bakery', icon: '🍞', feature: 'a tall floury hat that wobbles', speaker: 'bramble', favourite: 'cake' },
  { id: 'pebble', name: 'Captain Pebble', house: 'shop', icon: '⛏️', feature: 'a huge moustache and a tiny pickaxe', speaker: 'pebble', favourite: 'carrot' },
  { id: 'fern', name: 'Fern the Farmer', house: 'farmhouse', icon: '🥕', feature: 'a sunhat with a carrot in the band', speaker: 'fern', favourite: 'apple' },
  { id: 'willow', name: 'Granny Willow', house: 'granny', icon: '🧶', feature: 'round glasses and a very long knitted scarf', speaker: 'granny', favourite: 'biscuit' },
];

/** One per sky town house. Each uses an existing voice. */
export const TOWNSFOLK: VillagerDef<TownsfolkId>[] = [
  { id: 'mossy', name: 'Mossy the Gardener', house: 'cottage', icon: '🌿', feature: 'a broad hat with a daisy', speaker: 'fern', favourite: 'carrot' },
  { id: 'dot', name: 'Dot the Painter', house: 'bakery', icon: '🎨', feature: 'a beret and a paint-splashed apron', speaker: 'pebble', favourite: 'apple' },
  { id: 'biscuit', name: 'Biscuit the Cook', house: 'shop', icon: '🥣', feature: 'a red neckerchief and a wooden spoon', speaker: 'bramble', favourite: 'cake' },
  { id: 'nan', name: 'Nan Fern-Tail', house: 'farmhouse', icon: '🧶', feature: 'round glasses and a shawl', speaker: 'granny', favourite: 'biscuit' },
];

/**
 * Hellos. Lines policy (tests enforce it): British, at most 12 words, no cheers or sound words,
 * four variants (Granny Willow has a fifth, her wool hint), true wherever and however often the greeting can fire (it repeats), nothing promised for
 * later steps and no claims about what he can see.
 */
export const VILLAGER_LINES: Record<VillagerId, string[]> = {
  bramble: [
    'Hello, neighbour! Welcome to my bakery.',
    'Hello! I am Bramble, the baker.',
    'My floury hat wobbles when I laugh!',
    'Hello, friend. You can come in.',
  ],
  pebble: [
    'Hello, neighbour! I am Captain Pebble.',
    'Welcome to my shop, friend.',
    'Shiny stones are my favourite thing in the world.',
    'Hello there, friend. My moustache says hello too.',
  ],
  fern: [
    "Hello! I'm Fern, the farmer.",
    "I'm going to grow lots of food.",
    'Welcome to my farmhouse, neighbour.',
    'Hello, neighbour. Come in if you like.',
  ],
  willow: [
    'Hello, dear. I am Granny Willow.',
    'Hello, dear. I like to knit.',
    'I knit all my own scarves, dear.',
    'Hello, dear. Come in and sit down.',
    'Sheep give us wool, dear. Try giving one a carrot.',
  ],
  mossy: [
    'Hello, neighbour! I am Mossy the gardener.',
    'Hello, friend. I like growing things.',
    'Welcome, neighbour. Gardens are my favourite places.',
    'Hello there! I like a bit of green.',
  ],
  dot: [
    'Hello, neighbour! I am Dot the painter.',
    'Hello there! I like mixing my own colours.',
    'Welcome, friend. I love to paint.',
    'Hello! A dab of colour makes me smile.',
  ],
  biscuit: [
    'Hello, neighbour! I am Biscuit the cook.',
    'Hello, friend. I love to stir a big pot.',
    'Welcome! My favourite place is the kitchen.',
    'Hello there! A wooden spoon is my favourite tool.',
  ],
  nan: [
    'Hello, dear. I am Nan Fern-Tail.',
    'Hello, neighbour. I like a spot of knitting.',
    'Welcome, dear. Make yourself at home.',
    'Hello there, dear. I do like a cosy shawl.',
  ],
};

/**
 * Fern's farm lines (a separate set from her hellos, spoken in her own voice). The first is her very
 * first hello, once per save, with the starter seeds; the second tops up an empty bag. Both are true
 * wherever they fire: she is giving seeds.
 */
export const FERN_LINES: { seedGift: string[]; moreSeeds: string[] } = {
  seedGift: [
    'Here are some seeds for your garden.',
    'Plant these seeds and watch them grow.',
    "I've brought you some seeds, neighbour.",
    'Some seeds for you. Have a go!',
  ],
  moreSeeds: [
    "You're out of seeds. Here are some more.",
    'Here are some more seeds for you.',
    'More seeds for your garden, neighbour.',
    'Fresh seeds for the garden. Off you go!',
  ],
};

/** A variant for a villager, never the same one twice in a row. */
export function pickVillagerLine(id: VillagerId, last: string | undefined, rng: () => number = Math.random): string {
  const variants = VILLAGER_LINES[id];
  const pool = variants.length > 1 ? variants.filter(v => v !== last) : variants;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))] ?? '';
}

/** The picture over each house door, so the houses can be told apart without reading. */
export const DOOR_EMBLEMS: Record<HouseId, string> = {
  cottage: '🏠',
  bakery: '🍞',
  shop: '⛏️',
  farmhouse: '🥕',
  granny: '🧶',
};
