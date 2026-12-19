import { expect, test } from '@playwright/test';
import { HERO_KEY } from '../src/render/heroSetting';
import { frames, press, URL, type FarmDbg } from './helpers';

test('choose a character on first launch, keep it on reload, and change it from Grown-ups', async ({ page }) => {
  const picker = page.getByRole('dialog', { name: 'Choose a character' });
  const state = () => page.evaluate(() => {
    const d = window.__debug as unknown as FarmDbg;
    return { hero: d.hero(), paused: d.game.paused, pos: d.playerPos() };
  });

  await page.goto(URL);
  await expect(picker).toBeVisible({ timeout: 30_000 });
  await expect(picker.getByRole('button')).toHaveCount(3);
  await expect.poll(() => picker.locator('img').evaluateAll(images => {
    const loaded = (images as HTMLImageElement[]).filter(image => image.naturalWidth > 0);
    return new Set(loaded.map(image => image.src)).size;
  })).toBe(3);
  expect(await page.evaluate(key => localStorage.getItem(key), HERO_KEY)).toBeNull();
  const frozen = await state();
  expect(frozen.paused).toBe(true);
  await page.keyboard.press('ArrowRight');
  await expect(picker.getByRole('button', { name: 'Purple overalls' })).toBeFocused();
  await frames(page);
  expect(await state()).toEqual(frozen);

  await page.keyboard.press('Enter');
  await expect(picker).toBeHidden();
  expect(await state()).toMatchObject({ hero: 'B', paused: false });
  expect(await page.evaluate(key => localStorage.getItem(key), HERO_KEY)).toBe('B');

  await page.reload();
  await page.waitForFunction(() => !!window.__debug);
  await expect(page.locator('#loading')).toBeHidden();
  await expect(picker).toBeHidden();
  expect(await state()).toMatchObject({ hero: 'B', paused: false });

  await press(page, 12, 12, 3400);
  const sum = await page.getByTestId('gate-sum').textContent();
  const [a, b] = sum!.match(/\d+/g)!.map(Number);
  for (const digit of String(a + b)) await page.locator('.gu-gate').getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await page.getByRole('button', { name: 'Change character' }).click();
  await expect(picker.getByRole('button', { name: 'Purple overalls' })).toBeFocused();
  await picker.getByRole('button', { name: 'Red shirt' }).tap();
  expect(await state()).toMatchObject({ hero: 'C', paused: false });
  expect(await page.evaluate(key => localStorage.getItem(key), HERO_KEY)).toBe('C');
});
