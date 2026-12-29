import { expect, test, type Page } from '@playwright/test';
import { USAGE_KEY } from '../src/core/usage';
import { gotoGame, URL } from './helpers';

/** Today's play time already used up (or nearly), as the game stores it. */
async function open(page: Page, playedMinutes: number): Promise<void> {
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await gotoGame(page, URL, { [USAGE_KEY]: JSON.stringify({ days: { [day]: playedMinutes * 60_000 }, reminderMinutes: 0, dailyMinutes: 30 }) });
  await started(page);
}

/** The world is made behind the loading picture first. */
async function started(page: Page): Promise<void> {
  await page.waitForFunction(() => !!(window as any).__debug, undefined, { timeout: 90_000 });
}

test('used up: "See you tomorrow!" stays through a reload, and a grown-up can give ten more minutes', async ({ page }) => {
  test.setTimeout(180_000);
  await open(page, 31);
  const end = page.locator('.day-end');
  await expect(end).toBeVisible({ timeout: 30_000 });
  await expect(end).toContainText('See you tomorrow!');
  await page.screenshot({ path: 'test-results/day-end.png' });
  await page.reload();
  await started(page);
  await expect(end).toBeVisible({ timeout: 60_000 });

  const hold = await page.locator('.day-end-adults').boundingBox();
  await page.mouse.move(hold!.x + hold!.width / 2, hold!.y + hold!.height / 2);
  await page.mouse.down();
  const sum = page.getByTestId('gate-sum');
  await expect(sum).toBeVisible({ timeout: 15_000 });
  await page.mouse.up();
  const [a, b] = (await sum.textContent())!.match(/\d+/g)!.map(Number);
  for (const c of `${a! + b!}`) await page.locator('.gu-key', { hasText: c }).click();
  await page.locator('.gu-ok').click();
  await expect(page.locator('.gu-left')).toContainText('used up');
  await page.locator('.gu-section-time').screenshot({ path: 'test-results/day-menu.png' });
  await page.locator('.gu-more').click();
  await expect(page.locator('.gu-left')).toContainText('10 minutes left');
  await page.locator('.gu-close').click();
  await expect(end).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as { __debug: { game: { paused: boolean } } }).__debug.game.paused)).toBe(false);
});

test('a puzzle on the go is never cut off', async ({ page }) => {
  test.setTimeout(180_000);
  await open(page, 20);
  await page.evaluate(() => {
    const d = (window as any).__debug;
    d.wizard().open();
    d.wizard().tab('puzzle');
  });
  // His screen ignores taps for a moment after it opens, so tap until the puzzle is really there.
  await expect.poll(() => page.evaluate(() => {
    document.querySelector<HTMLElement>('.wiz-door[data-track="everyday"]')?.click();
    return (window as any).__debug.wizard().puzzle()?.solved;
  }), { timeout: 15_000 }).toBe(false);
  await page.evaluate(() => {
    const d = (window as any).__debug;
    for (let i = 0; i < 130; i++) d.usage.tick(5000, true);
  });
  const now = () => page.evaluate(() => {
    const d = (window as any).__debug;
    return { left: d.usage.leftMs(), solved: d.wizard().puzzle()?.solved };
  });
  expect(await now()).toEqual({ left: 0, solved: false });
  await page.waitForTimeout(1500);
  await expect(page.locator('.day-end')).toBeHidden();
  await expect(page.locator('.wizard-screen')).toBeVisible();
  await page.evaluate(() => (window as any).__debug.wizard().close());
  await expect(page.locator('.day-end')).toBeVisible({ timeout: 15_000 });
});
