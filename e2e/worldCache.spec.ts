import { expect, test } from '@playwright/test';
import { ready } from './helpers';

type Debug = {
  worldKept(): boolean; genMs(): number; saveNow(): unknown;
  game: { world: { buffer: Uint8Array; get(x: number, y: number, z: number): number; set(x: number, y: number, z: number, id: number): void; topSolidY(x: number, z: number): number; edits(): number[][] } };
};
const BRICKS = 10;

test('the second start uses the kept world, with what he built still on top', async ({ page }) => {
  test.setTimeout(100_000);
  const read = () => page.evaluate(() => {
    const d = (window as unknown as { __debug: Debug }).__debug;
    let h = 0; // every cell counts
    for (const c of d.game.world.buffer) h = (Math.imul(h, 31) + c) | 0;
    return { kept: d.worldKept(), ms: d.genMs(), hash: h, edits: d.game.world.edits().length };
  });
  await ready(page);
  const at = await page.evaluate(id => {
    const d = (window as unknown as { __debug: Debug }).__debug, w = d.game.world;
    const cell: [number, number, number] = [100, w.topSolidY(100, 100) + 1, 100];
    w.set(...cell, id);
    d.saveNow();
    return cell;
  }, BRICKS);
  const first = await read();
  expect(first.kept).toBe(false);
  // expect.poll waits for the answer itself (waitForFunction would take the promise for a yes).
  await expect.poll(() => page.evaluate(() => new Promise<boolean>(res => {
    const q = indexedDB.open('blockpals-world', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('world');
    q.onsuccess = () => {
      const g = q.result.transaction('world').objectStore('world').get('home');
      g.onsuccess = () => { q.result.close(); res(g.result !== undefined); };
    };
    q.onerror = () => res(false);
  })), { timeout: 40_000, intervals: [1000] }).toBe(true);

  await ready(page);
  const second = await read();
  console.log(`first ${Math.round(first.ms)} ms, second ${Math.round(second.ms)} ms`);
  expect(second.kept).toBe(true);
  expect(second.hash).toBe(first.hash);
  expect(second.edits).toBe(first.edits);
  expect(await page.evaluate(c => (window as unknown as { __debug: Debug }).__debug.game.world.get(...(c as [number, number, number])), at)).toBe(BRICKS);
});
