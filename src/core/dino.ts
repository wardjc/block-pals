/** Professor Fossil's prizes: the four dinosaur blocks and the fossil bones. Pure. */
import { BlockId } from './blocks';

/** The dinosaur blocks, in their fixed order (ties between prizes). */
export const DINO_BLOCKS = [BlockId.Amber, BlockId.FossilStone, BlockId.SpeckledShell, BlockId.FernBlock] as const;

/** Blocks given for each solved dinosaur puzzle. */
export const DINO_PRIZE_BLOCKS = 2;

/** The three skeletons, filled in this order. */
export const SKELETONS = ['three-horn', 'plate-back', 'long-neck'] as const;
export const BONES_PER_SKELETON = 6;
/** Bones in all. Past this he still gets the blocks. */
export const BONES_MAX = SKELETONS.length * BONES_PER_SKELETON;

/** How many bones each skeleton shows (0..6), in SKELETONS order, for a total of `bones`. */
export function skeletonBones(bones: number): number[] {
  const total = Number.isFinite(bones) ? Math.max(0, Math.min(BONES_MAX, Math.floor(bones))) : 0;
  return SKELETONS.map((_, i) => Math.max(0, Math.min(BONES_PER_SKELETON, total - i * BONES_PER_SKELETON)));
}
