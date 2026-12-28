import { expect, test } from '@playwright/test';
import { HERO_KEY } from '../src/render/heroSetting';
import { NEWS } from '../src/content/news';
import { NEWS_KEY } from '../src/core/news';
import { frames, gotoGame, URL } from './helpers';

test("Pip's news card shows once to a returning player, and never to a new one", async ({ page }) => {
  test.setTimeout(600_000); // a slow shared machine draws few frames
  const card = page.locator('.news-card');
  const seen = () => page.evaluate(k => localStorage.getItem(k), NEWS_KEY);
  const settle = async (): Promise<void> => {
    await expect(page.locator('#loading')).toHaveCount(0, { timeout: 60_000 });
    await frames(page, 10);
    await page.touchscreen.tap(640, 300); // the first tap: audio unlocks and Pip says hello
  };

  // A brand new player (the helper is bypassed for the news key): marked up to date, nothing shown.
  await page.addInitScript(k => { if (!sessionStorage.getItem('fresh')) localStorage.removeItem(k); }, HERO_KEY);
  await page.goto(URL);
  await page.locator('.hero-picker button').first().click();
  await settle();
  await expect.poll(seen).toBe(NEWS[0].id);
  await page.waitForTimeout(3000);
  await expect(card).toBeHidden();

  // The same player, now with a save and older news: the card comes after the greeting.
  await page.evaluate(([k, h]) => {
    window.dispatchEvent(new Event('pagehide')); // the game writes its save
    sessionStorage.setItem('fresh', '1');
    localStorage.setItem(k, 'older');
    localStorage.setItem(h, 'A');
  }, [NEWS_KEY, HERO_KEY]);
  await gotoGame(page);
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('blockpals.save.')))).toBe(true);
  await expect(card).toBeHidden(); // never over the loading picture or before the greeting
  await settle();
  await expect(card).toBeVisible({ timeout: 180_000 }); // after his hello and any waiting line
  await expect(card).toContainText(NEWS[0].title);
  await expect(card).toContainText(NEWS[0].line);
  expect(await seen()).toBe(NEWS[0].id);
  await page.screenshot({ path: test.info().outputPath('news.png') });
  await card.getByRole('button', { name: 'Close' }).tap();
  await expect(card).toBeHidden();

  await page.reload();
  await settle();
  await page.waitForTimeout(5000);
  await expect(card).toBeHidden();
});
