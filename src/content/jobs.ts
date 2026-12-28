import { BlockId } from '../core/blocks';
import { ItemId, type StackId } from '../core/items';
import type { HomeVillagerId } from './villagers.ts';

/**
 * The villagers' picture jobs, in the order each one offers them. `bring` jobs count what is in his bag;
 * the others count what he does after saying yes. `say` is spoken by the villager.
 */
export type JobKind = 'bring' | 'plant' | 'pick' | 'feed' | 'cat';
export interface JobDef {
  kind: JobKind;
  /** The picture: what to bring or pick (for plant, a seed). */
  id?: StackId;
  n: number;
  say: string;
}

export const JOBS: Record<HomeVillagerId, readonly JobDef[]> = {
  bramble: [
    { kind: 'bring', id: ItemId.Wheat, n: 3, say: 'Could you bring me three wheat, please?' },
    { kind: 'bring', id: ItemId.Egg, n: 2, say: 'Could you bring me two eggs, please?' },
    { kind: 'bring', id: ItemId.Milk, n: 2, say: 'Could you bring me two milks, please?' },
  ],
  pebble: [
    { kind: 'bring', id: BlockId.Stone, n: 5, say: 'Could you bring five stone blocks, friend?' },
    { kind: 'bring', id: BlockId.Sand, n: 3, say: 'Could you bring three sand blocks, friend?' },
  ],
  fern: [
    { kind: 'plant', id: ItemId.WheatSeed, n: 3, say: 'Could you plant three seeds for me?' },
    { kind: 'pick', id: ItemId.Carrot, n: 3, say: 'Could you pick three carrots for me?' },
    { kind: 'feed', n: 2, say: 'Could you feed two animals for me?' },
  ],
  willow: [
    { kind: 'bring', id: ItemId.Wool, n: 1, say: 'Could you bring me one wool, dear?' },
    { kind: 'cat', n: 1, say: 'My cat has wandered off. Can you find her?' },
    { kind: 'bring', id: ItemId.Apple, n: 1, say: 'Could you bring me one apple, dear?' },
  ],
};
