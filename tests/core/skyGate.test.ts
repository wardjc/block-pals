import { describe, expect, it } from 'vitest';
import { Inventory } from '../../src/core/inventory';
import { STAR_BLOCKS } from '../../src/core/mythical';
import { skyOpen, starsWon } from '../../src/core/skyGate';
import { newWizardState, puzzleReward } from '../../src/game/wizardTrade';

const win = (inv: Inventory, w: ReturnType<typeof newWizardState>) => puzzleReward(inv, undefined, 'star', w)?.kind;

describe('the arch to the sky', () => {
  it('opens after eight Star wins, each a new kind, even when he uses every block at once', () => {
    const inv = new Inventory();
    const w = newWizardState();
    const kinds = new Set<number | undefined>();
    for (let i = 0; i < 8; i++) {
      expect(skyOpen(w)).toBe(false);
      const kind = win(inv, w)!;
      kinds.add(kind);
      inv.remove(kind, 1);
      expect(starsWon(w).filter(Boolean)).toHaveLength(i + 1);
    }
    expect(kinds).toEqual(new Set(STAR_BLOCKS));
    expect(skyOpen(w)).toBe(true);
  });

  it('counts wins from before the arch and gives only the missing kinds', () => {
    const inv = new Inventory();
    const w = newWizardState();
    w.starBlocks = { [STAR_BLOCKS[0]]: 3, [STAR_BLOCKS[2]]: 1 };
    const got = Array.from({ length: 6 }, () => win(inv, w));
    expect(new Set(got)).toEqual(new Set(STAR_BLOCKS.filter((_, i) => i !== 0 && i !== 2)));
    expect(skyOpen(w)).toBe(true);
  });

  it('skips a full stack and gives nothing when all are full', () => {
    const inv = new Inventory();
    const w = newWizardState();
    inv.add(STAR_BLOCKS[0], 99);
    expect(win(inv, w)).toBe(STAR_BLOCKS[1]);
    for (const id of STAR_BLOCKS) inv.add(id, 99 - inv.count(id));
    expect(win(inv, w)).toBeUndefined();
  });
});
