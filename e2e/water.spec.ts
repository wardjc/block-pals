import { test, expect, type Page } from '@playwright/test';
import { frames, ready, screenOfCell, standLooking, type Cell, type FarmDbg } from './helpers';

// The bucket story: make it, fill it at the pond, pour a spring, build in the stream, scoop it up,
// pour again and reload. Ids: dirt 2, planks 8, spring 75, bucket 125, full bucket 126.
type WaterDbg = FarmDbg & { water(): { springs: number; cells: number; trickling: boolean }; giveItem(id: number, n: number): void };

const dbg = <T>(page: Page, fn: (d: WaterDbg) => T): Promise<T> =>
  page.evaluate(src => (new Function('d', `return (${src})(d);`))((window as unknown as { __debug: unknown }).__debug), fn.toString()) as Promise<T>;
const bag = (page: Page) => dbg(page, d => Object.fromEntries(d.bag().map(s => [s.id, s.count])));
const blockAt = (page: Page, c: Cell) => page.evaluate(([x, y, z]) => (window.__debug as unknown as WaterDbg).game.world.get(x, y, z), c);
const select = (page: Page, id: number) => page.evaluate(i => (window.__debug as unknown as WaterDbg).selectStack(i), id);

async function tapCell(page: Page, cell: Cell, dy: number): Promise<void> {
  const p = await screenOfCell(page, cell, dy);
  await page.waitForTimeout(250); // past the tap debounce
  await page.touchscreen.tap(p.x, p.y);
  await frames(page, 5);
}

test('make, fill, pour, build in the stream, scoop it up, reload', async ({ page }) => {
  test.setTimeout(150_000);
  await ready(page);
  await dbg(page, d => { d.giveItem(8, 3); d.giveItem(2, 2); });

  await page.locator('.craft-btn').tap();
  await page.locator('.craft-choice[data-recipe="bucket"]').tap();
  await page.waitForTimeout(220);
  await page.locator('.craft-make').tap();
  await expect.poll(() => bag(page)).toMatchObject({ 125: 1 });
  await page.waitForTimeout(220);
  await page.locator('.craft-close').tap();
  await page.waitForTimeout(220);
  await page.locator('.craft-close').tap();

  // The village pool: stand beside it and touch the water.
  const pool = await dbg(page, d => d.layoutFarm().pool);
  const water: Cell = await page.evaluate(([x, z]) => {
    const w = (window.__debug as unknown as WaterDbg).game.world;
    for (let y = w.topSolidY(x, z) + 6; y > 0; y--) if (w.get(x, y, z) === 7) return [x, y, z] as [number, number, number];
    return [0, 0, 0] as [number, number, number];
  }, [pool.x0, pool.z0]);
  expect(await blockAt(page, water)).toBe(7);
  await standLooking(page, { x: pool.x0 - 2, z: pool.z0 }, water[0] + 0.5, water[2] + 0.5);
  const at = await page.evaluate(([x, y, z]) => (window.__debug as unknown as WaterDbg).screenOf(x + 0.5, y + 0.9, z + 0.5), water);
  await select(page, 125);
  await page.touchscreen.tap(at.x, at.y);
  await expect.poll(() => bag(page)).toMatchObject({ 126: 1 });
  expect(await blockAt(page, water)).toBe(7); // the pond is never lowered

  // A flat patch of our own, so the story does not depend on the hills.
  const me = await dbg(page, d => d.playerPos());
  const [px, py, pz] = [Math.floor(me.x) - 12, Math.floor(me.y) + 4, Math.floor(me.z)];
  await page.evaluate(([cx, cy, cz]) => {
    const w = (window.__debug as unknown as WaterDbg).game.world;
    for (let x = cx - 7; x <= cx + 7; x++) for (let z = cz - 7; z <= cz + 7; z++) {
      w.set(x, cy - 1, z, 1);
      for (let y = cy; y < cy + 6; y++) w.set(x, y, z, 0);
    }
  }, [px, py, pz]);
  await standLooking(page, { x: px, z: pz - 3 }, px + 0.5, pz + 0.5);

  const spring: Cell = [px, py, pz - 1];
  await tapCell(page, [px, py - 1, pz - 1], 1);
  await expect.poll(() => blockAt(page, spring)).toBe(75);
  expect(await bag(page)).toMatchObject({ 125: 1 });
  await expect.poll(() => dbg(page, d => d.water().cells)).toBeGreaterThan(20);
  await expect.poll(() => dbg(page, d => d.water().trickling)).toBeDefined();

  // Building in the stream is like building in air.
  const inStream: Cell = [px + 1, py, pz - 2];
  await select(page, 2);
  await tapCell(page, [px + 1, py - 1, pz - 2], 1);
  await expect.poll(() => blockAt(page, inStream)).toBe(2);

  await select(page, 125);
  await tapCell(page, spring, 0.3);
  await expect.poll(() => blockAt(page, spring)).toBe(0);
  expect(await bag(page)).toMatchObject({ 126: 1 });
  await expect.poll(() => dbg(page, d => d.water().cells)).toBe(0);

  await tapCell(page, [px, py - 1, pz - 1], 1);
  await expect.poll(() => blockAt(page, spring)).toBe(75);
  await dbg(page, d => d.saveNow());
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __debug?: unknown }).__debug, undefined, { timeout: 30_000 });
  await expect.poll(() => blockAt(page, spring)).toBe(75);
  expect(await bag(page)).toMatchObject({ 125: 1 });
  await expect.poll(() => dbg(page, d => d.water().cells)).toBeGreaterThan(20);
});
