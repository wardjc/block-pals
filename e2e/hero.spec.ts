import { expect, test, type Locator } from '@playwright/test';
import { HERO_KEY } from '../src/render/heroSetting';
import { frames, press, URL, type FarmDbg } from './helpers';

async function expectGrid(picker: Locator): Promise<void> {
  const cards = picker.getByRole('button');
  await expect(cards).toHaveCount(6);
  expect(await cards.evaluateAll(buttons => {
    const boxes = buttons.map(button => button.getBoundingClientRect());
    const [a, b, c, d, e, f] = boxes;
    const inside = boxes.every(r => r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth);
    const large = boxes.every(r => r.width >= 88 && r.height >= 88);
    const rows = a.top === b.top && b.top === c.top && d.top === e.top && e.top === f.top && a.bottom <= d.top;
    const columns = a.left === d.left && b.left === e.left && c.left === f.left && a.right <= b.left && b.right <= c.left;
    return { inside, large, rows, columns };
  })).toEqual({ inside: true, large: true, rows: true, columns: true });
}

test('choose, reload and change a character at desktop and phone sizes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const picker = page.getByRole('dialog', { name: 'Choose a character' });
  const state = () => page.evaluate(() => {
    const d = window.__debug as unknown as FarmDbg;
    return { hero: d.hero(), paused: d.game.paused, pos: d.playerPos() };
  });

  await page.goto(URL);
  await expect(picker).toBeVisible({ timeout: 30_000 });
  await expectGrid(picker);
  await expect.poll(() => picker.locator('img').evaluateAll(images => {
    const loaded = (images as HTMLImageElement[]).filter(image => image.naturalWidth > 0);
    return new Set(loaded.map(image => image.src)).size;
  })).toBe(6);
  expect(await page.evaluate(key => localStorage.getItem(key), HERO_KEY)).toBeNull();
  const frozen = await state();
  expect(frozen.paused).toBe(true);
  await page.keyboard.press('ArrowRight');
  await expect(picker.getByRole('button', { name: 'Purple overalls' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(picker.getByRole('button', { name: 'Strawberry cap' })).toBeFocused();
  await frames(page);
  expect(await state()).toEqual(frozen);

  await page.keyboard.press('Enter');
  await expect(picker).toBeHidden();
  expect(await state()).toMatchObject({ hero: 'E', paused: false });
  expect(await page.evaluate(key => localStorage.getItem(key), HERO_KEY)).toBe('E');

  await page.reload();
  await page.waitForFunction(() => !!window.__debug);
  await expect(page.locator('#loading')).toBeHidden();
  await expect(picker).toBeHidden();
  expect(await state()).toMatchObject({ hero: 'E', paused: false });

  await page.setViewportSize({ width: 568, height: 320 });
  await press(page, 12, 12, 3400);
  const sum = await page.getByTestId('gate-sum').textContent();
  const [a, b] = sum!.match(/\d+/g)!.map(Number);
  for (const digit of String(a + b)) await page.locator('.gu-gate').getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await page.getByRole('button', { name: 'Change character' }).click();
  await expectGrid(picker);
  await expect(picker.getByRole('button', { name: 'Strawberry cap' })).toBeFocused();
  await picker.getByRole('button', { name: 'Flying goggles' }).tap();
  expect(await state()).toMatchObject({ hero: 'F', paused: false });
  expect(await page.evaluate(key => localStorage.getItem(key), HERO_KEY)).toBe('F');
});
