import { BlockId } from '../core/blocks';
import { ItemId, type StackId } from '../core/items';
import { JOB_LINES } from './friendWords.ts';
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
    { kind: 'bring', id: ItemId.Wheat, n: 3, say: JOB_LINES.bramble[0] },
    { kind: 'bring', id: ItemId.Egg, n: 2, say: JOB_LINES.bramble[1] },
    { kind: 'bring', id: ItemId.Milk, n: 2, say: JOB_LINES.bramble[2] },
  ],
  pebble: [
    { kind: 'bring', id: BlockId.Stone, n: 5, say: JOB_LINES.pebble[0] },
    { kind: 'bring', id: BlockId.Sand, n: 3, say: JOB_LINES.pebble[1] },
  ],
  fern: [
    { kind: 'plant', id: ItemId.WheatSeed, n: 3, say: JOB_LINES.fern[0] },
    { kind: 'pick', id: ItemId.Carrot, n: 3, say: JOB_LINES.fern[1] },
    { kind: 'feed', n: 2, say: JOB_LINES.fern[2] },
  ],
  willow: [
    { kind: 'bring', id: ItemId.Wool, n: 1, say: JOB_LINES.willow[0] },
    { kind: 'cat', n: 1, say: JOB_LINES.willow[1] },
    { kind: 'bring', id: ItemId.Apple, n: 1, say: JOB_LINES.willow[2] },
  ],
};
