import { expect, test } from '@playwright/test';
import { BlockId } from '../src/core/blocks';
import { frames, ready, type Cell, type FarmDbg } from './helpers';

interface StrollDbg extends FarmDbg {
  villagers(): Array<{ id: string; x: number; y: number; z: number; state: string }>;
  strollNow(id: string): void;
  skipVillageWalk(): void;
  village(): { houses: Array<{ id: string; rect: { x0: number; z0: number; x1: number; z1: number }; doorFront: Cell; doorInside: Cell; floor: Cell[] }> };
}

test('a villager strolls out of the door, and he can build where they stand', async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  const rect = await page.evaluate(() => {
    const d = window.__debug as unknown as StrollDbg;
    d.skipVillageWalk();
    d.strollNow('bramble');
    return d.village().houses.find(h => h.id === 'bakery')!.rect;
  });
  const bramble = () => page.evaluate(() => (window.__debug as unknown as StrollDbg).villagers().find(v => v.id === 'bramble')!);
  await expect.poll(async () => {
    const v = await bramble();
    return v.x < rect.x0 || v.x >= rect.x1 + 1 || v.z < rect.z0 || v.z >= rect.z1 + 1;
  }, { timeout: 90_000 }).toBe(true);

  // He comes close: they stop, and a block goes where they stand.
  const placed = await page.evaluate(planks => {
    const d = window.__debug as unknown as StrollDbg;
    const v = d.villagers().find(o => o.id === 'bramble')!;
    const cell: Cell = [Math.floor(v.x), v.y, Math.floor(v.z)];
    const beside = [[2, 0], [-2, 0], [0, 2], [0, -2]].some(([dx, dz]) => d.teleport(cell[0] + dx + 0.5, cell[1], cell[2] + dz + 0.5));
    d.giveItem(planks, 1);
    d.game.selected = planks;
    d.game.applyIntent({ kind: 'place', cell });
    return { beside, cell, block: d.game.world.get(...cell) };
  }, BlockId.Planks);
  expect(placed.beside).toBe(true);
  expect(placed.block).toBe(BlockId.Planks);
  await frames(page, 5);
  const after = await bramble();
  expect([Math.floor(after.x), after.y, Math.floor(after.z)]).not.toEqual(placed.cell);
});
