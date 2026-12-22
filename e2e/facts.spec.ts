import { expect, test } from '@playwright/test';
import { ready } from './helpers';

// "Find out": the magnifying glass in the backpack opens a card for what he holds, and Pip reads it.
test('the Find out card opens, goes next, repeats, closes, and selecting still works', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const d = window.__debug as unknown as { giveItem(id: number, n: number): void; selectStack(id: number | 'hand'): void; openBag(): void };
    d.giveItem(103, 1); // an apple sapling
    d.giveItem(108, 3); // eggs
    d.selectStack(108);
    d.openBag();
  });
  const bag = page.getByRole('dialog', { name: 'Backpack' });
  await expect(bag).toBeVisible();
  await page.evaluate(() => (window.__debug as unknown as { resumeAudio(): void }).resumeAudio());
  const paused = () => page.evaluate(() => (window.__debug as unknown as { game: { paused: boolean } }).game.paused);
  expect(await paused()).toBe(true);

  await bag.getByRole('button', { name: 'Find out' }).tap();
  const card = bag.locator('.fact-card');
  await expect(card).toBeVisible();
  await expect(card.locator('.fact-name')).toHaveText('Egg');
  await expect(card.locator('.fact-text')).toContainText('hen');
  const last = () => page.evaluate(() => (window.__debug as unknown as { voiceLast(): { source: string; key: string } }).voiceLast());
  await expect.poll(async () => (await last()).source, { timeout: 15_000 }).toBe('clip');
  const first = (await last()).key;
  expect(first).toMatch(/^pip\//);

  // Everything fits and is big enough to press.
  const sizes = await card.locator('button').evaluateAll(bs => bs.map(b => { const r = b.getBoundingClientRect(); return r.width >= 88 && r.height >= 88 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
  expect(sizes).toEqual([true, true, true, true]);

  await card.getByRole('button', { name: 'Next' }).tap();
  await expect(card.locator('.fact-name')).not.toHaveText('Egg');
  await expect.poll(async () => (await last()).key, { timeout: 15_000 }).not.toBe(first);
  const second = (await last()).key;
  await page.keyboard.press('ArrowLeft');
  await expect(card.locator('.fact-name')).toHaveText('Egg');
  await expect.poll(async () => (await last()).key, { timeout: 15_000 }).toBe(first);
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await last()).key, { timeout: 15_000 }).toBe(second);

  await card.getByRole('button', { name: 'Hear again' }).tap();
  await expect.poll(async () => (await last()).key, { timeout: 15_000 }).toBe(second);
  expect(await paused()).toBe(true);

  await card.getByRole('button', { name: 'Close' }).tap();
  await expect(card).toBeHidden();
  await expect(bag).toBeVisible();

  // Selecting a stack in the backpack is as it always was.
  await bag.locator('.bag-stack').first().tap();
  await expect(bag).toBeHidden();
  expect(await paused()).toBe(false);
});

test('the card fits a phone in landscape and in portrait', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const d = window.__debug as unknown as { giveItem(id: number, n: number): void; selectStack(id: number | 'hand'): void; openBag(): void };
    d.giveItem(123, 1);
    d.selectStack('hand');
    d.openBag();
  });
  for (const [width, height] of [[740, 360], [360, 740]]) {
    await page.setViewportSize({ width, height });
    const bag = page.getByRole('dialog', { name: 'Backpack' });
    await bag.getByRole('button', { name: 'Find out' }).click();
    const card = bag.locator('.fact-card');
    await expect(card).toBeVisible();
    const fits = await card.evaluate(c => {
      const inside = (r: DOMRect) => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      return [c, ...c.querySelectorAll('button, .fact-name, .fact-text, .fact-pic-wrap')].every(e => inside(e.getBoundingClientRect())) && c.scrollHeight <= c.clientHeight + 1;
    });
    expect(fits, `${width}x${height}`).toBe(true);
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(bag).toBeVisible();
  }
});
