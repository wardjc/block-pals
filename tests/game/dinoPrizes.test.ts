import { describe, expect, it } from 'vitest';
import { BlockId, isCarriable } from '../../src/core/blocks';
import { BONES_MAX, DINO_BLOCKS, skeletonBones } from '../../src/core/dino';
import { Inventory } from '../../src/core/inventory';
import { buy, claimGift, dinoReward, newWizardState, puzzleReward, recordSolve, trackClean } from '../../src/game/wizardTrade';
import { TILE_NAMES, tileFor } from '../../src/render/atlas';

describe('Professor Fossil’s prizes', () => {
  it('uses four new ids and leaves 75 to 79 spare', () => {
    expect([...DINO_BLOCKS]).toEqual([80, 81, 82, 83]);
    for (const id of DINO_BLOCKS) expect(isCarriable(id)).toBe(true);
    for (let id = 75; id <= 79; id++) expect(isCarriable(id)).toBe(false);
    const tiles = DINO_BLOCKS.map(id => tileFor(id as BlockId, 'top'));
    expect(TILE_NAMES.slice(-4)).toEqual(tiles);
  });

  it('gives one bone and 2 of the block he holds fewest of', () => {
    const bag = new Inventory();
    const w = newWizardState();
    bag.add(BlockId.Amber, 3);
    expect(dinoReward(bag, w)).toEqual({ bone: 1, block: { kind: BlockId.FossilStone, n: 2 } });
    expect(dinoReward(bag, w)).toEqual({ bone: 2, block: { kind: BlockId.SpeckledShell, n: 2 } });
    expect(bag.count(BlockId.FossilStone)).toBe(2);
    expect(w).toMatchObject({ bones: 2, dinoBlocks: { 81: 2, 82: 2 } });
  });

  it('stops at 18 bones but still gives blocks', () => {
    const w = newWizardState();
    w.bones = BONES_MAX - 1;
    expect(dinoReward(new Inventory(), w).bone).toBe(18);
    const after = dinoReward(new Inventory(), w);
    expect(after.bone).toBeNull();
    expect(after.block?.n).toBe(2);
    expect(w.bones).toBe(18);
  });

  it('skips full stacks, counts only what fitted, and still gives the bone when all are full', () => {
    const bag = new Inventory();
    const w = newWizardState();
    for (const id of DINO_BLOCKS) bag.add(id, id === BlockId.FernBlock ? 98 : 99);
    expect(dinoReward(bag, w)).toEqual({ bone: 1, block: { kind: BlockId.FernBlock, n: 1 } });
    expect(dinoReward(bag, w)).toEqual({ bone: 2, block: null });
    expect(w.dinoBlocks).toEqual({ 83: 1 });
  });

  it('is never sold or given as a gift, and the other tracks never give it', () => {
    const bag = new Inventory();
    const w = newWizardState();
    for (const id of DINO_BLOCKS) {
      expect(claimGift(bag, id, w).ok).toBe(false);
      expect(buy(bag, id).ok).toBe(false);
    }
    expect(puzzleReward(bag, undefined, 'everyday', w)?.kind).toBe(BlockId.StarlightCrystal);
    expect(puzzleReward(bag, undefined, 'star', w)?.kind).toBe(BlockId.HoneyStar);
    expect(w.bones).toBeUndefined();
    expect(puzzleReward(bag, undefined, 'dino', w)).toEqual({ kind: BlockId.Amber, n: 2 });
    expect(w.bones).toBe(1);
  });

  it('keeps its own solves and level', () => {
    const w = newWizardState();
    recordSolve(w, { clean: () => true }, 'dino');
    recordSolve(w, { clean: () => false }, 'dino');
    expect(w).toMatchObject({ solved: 0, clean: 0, dino: { solved: 2, clean: 1 } });
    expect(w.star).toBeUndefined();
    expect([trackClean(w, 'dino'), trackClean(w, 'star'), trackClean(w, 'everyday')]).toEqual([1, 0, 0]);
  });

  it('fills the skeletons in order, six bones each', () => {
    expect(skeletonBones(0)).toEqual([0, 0, 0]);
    expect(skeletonBones(7)).toEqual([6, 1, 0]);
    expect(skeletonBones(99)).toEqual([6, 6, 6]);
    expect(skeletonBones(NaN)).toEqual([0, 0, 0]);
  });
});
