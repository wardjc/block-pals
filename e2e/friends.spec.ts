import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { frames, ready, type Cell, type FarmDbg } from './helpers';

// A job from start to finish: accept, bring, heart and coins, reload, still there. Ids: wheat 107, coin 124.
type FriendDbg = FarmDbg & {
  friendship(): {
    state: { hearts: Record<string, number>; job?: { who: string } }; cardOpen: boolean; open(who: string): void;
    cat: Cell | null; overhead: string[]; position(who: string): { x: number; y: number; z: number };
  };
};
const SHOTS = process.env.SHOTS_DIR ?? '';

async function lookAt(page: Page, at: { x: number; y: number; z: number }, pitch = 0.45): Promise<{ x: number; y: number }> {
  await page.evaluate(([t, p]) => {
    const d = window.__debug as unknown as FriendDbg;
    const me = d.playerPos();
    d.setCamera(Math.atan2(t.x - me.x, t.z - me.z), p);
  }, [at, pitch] as const);
  await frames(page, 30);
  return page.evaluate(t => (window.__debug as unknown as FriendDbg).screenOf(t.x, t.y + 1, t.z), at);
}
const positionOf = (page: Page, who: string) => page.evaluate(w => (window.__debug as unknown as FriendDbg).friendship().position(w), who);
const bag = (page: Page) => page.evaluate(() => Object.fromEntries((window.__debug as unknown as FriendDbg).bag().map(s => [s.id, s.count])));

async function goInto(page: Page, house: string): Promise<void> {
  const cell = await page.evaluate(h => (window.__debug as unknown as FriendDbg).village().houses.find(o => o.id === h)!.doorInside, house);
  await page.evaluate(([x, y, z]) => (window.__debug as unknown as FriendDbg).teleport(x + 0.5, y, z + 0.5), cell);
  await frames(page, 10);
}

/** Taps the villager (walking over first when far) until their card is open. */
async function openCard(page: Page, who: string): Promise<void> {
  await expect(async () => {
    const p = await lookAt(page, await positionOf(page, who));
    await page.touchscreen.tap(p.x, p.y);
    await expect(page.locator('.vcard')).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 60_000 });
  await page.waitForTimeout(500); // past the opening tap's own click
}
async function tapEl(page: Page, selector: string): Promise<void> {
  await page.locator(selector).tap();
  await page.waitForTimeout(220);
}
async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

test('accept a job, finish it: a heart and coins, and both are there after a reload', async ({ page }) => {
  test.setTimeout(240_000);
  if (SHOTS) await page.setViewportSize({ width: 1200, height: 750 });
  await ready(page);
  await goInto(page, 'bakery');
  await openCard(page, 'bramble');
  await shot(page, 'card-shopkeeper-1200x750');
  await tapEl(page, '.vcard-tick');
  await tapEl(page, '.vcard-close');
  await expect(page.locator('.job-badge')).toContainText('0/3');
  await page.evaluate(() => (window.__debug as unknown as FriendDbg).giveItem(107, 4));
  await expect(page.locator('.job-badge')).toContainText('✔');
  await shot(page, 'job-badge-1200x750');
  await openCard(page, 'bramble');
  expect((await bag(page))[107]).toBe(4); // nothing is taken before the tick
  await shot(page, 'card-ready-1200x750');
  const coins = (await bag(page))[124] ?? 0; // Bramble may already have given him some
  await tapEl(page, '.vcard-tick');
  await expect.poll(() => bag(page)).toMatchObject({ 107: 1, 124: coins + 3 });
  await shot(page, 'card-done-1200x750');
  await tapEl(page, '.vcard-close');
  await expect(page.locator('.job-badge')).toBeHidden();
  await lookAt(page, await positionOf(page, 'bramble'), 0.35);
  await shot(page, 'hearts-villager-1200x750');

  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __debug?: unknown }).__debug, undefined, { timeout: 40_000 });
  await frames(page, 10);
  expect(await page.evaluate(() => (window.__debug as unknown as FriendDbg).friendship().state.hearts.bramble)).toBe(1);
  await expect.poll(() => bag(page), { timeout: 30_000 }).toMatchObject({ 107: 1, 124: coins + 3 });
});

test('screenshots: Willow, her cat, and the card on a small screen', async ({ page }) => {
  test.skip(!SHOTS, 'set SHOTS_DIR to write screenshots');
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1200, height: 750 });
  await ready(page);
  await goInto(page, 'granny');
  await openCard(page, 'willow');
  await shot(page, 'card-willow-1200x750');
  await tapEl(page, '.vcard-tick');
  await tapEl(page, '.vcard-close');
  // On to the cat job.
  await page.evaluate(() => (window.__debug as unknown as FriendDbg).friendship().open('willow'));
  await page.waitForTimeout(500);
  await tapEl(page, '.vcard-another');
  await tapEl(page, '.vcard-tick');
  await tapEl(page, '.vcard-close');
  await expect.poll(() => page.evaluate(() => (window.__debug as unknown as FriendDbg).friendship().cat), { timeout: 20_000 }).not.toBeNull();
  const cat = (await page.evaluate(() => (window.__debug as unknown as FriendDbg).friendship().cat))!;
  // Stand on open ground near her.
  await page.evaluate(([x, y, z]) => {
    const d = window.__debug as unknown as FriendDbg;
    for (const [dx, dz] of [[-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, 2], [-2, 2], [2, -2]]) if (d.teleport(x + dx + 0.5, y, z + dz + 0.5)) break;
  }, cat);
  const at = { x: cat[0] + 0.5, y: cat[1], z: cat[2] + 0.5 };
  await frames(page, 20);
  await lookAt(page, at, 0.6);
  await page.evaluate(() => { const d = window.__debug as unknown as FriendDbg; const c = d.camera(); d.setCamera(c.yaw + 0.7, 0.6); });
  await frames(page, 30);
  await shot(page, 'cat-waiting-1200x750');
  const p = await lookAt(page, { ...at, y: at.y - 0.5 }, 0.5);
  await page.touchscreen.tap(p.x, p.y);
  await expect.poll(() => page.evaluate(() => (window.__debug as unknown as FriendDbg).friendship().cat)).toBeNull();
  await goInto(page, 'granny');
  await openCard(page, 'willow');
  await tapEl(page, '.vcard-tick');
  await tapEl(page, '.vcard-close');
  await lookAt(page, await positionOf(page, 'willow'), 0.35);
  await shot(page, 'hearts-willow-1200x750');

  // A best friend has a heart by their door.
  await page.evaluate(() => { (window.__debug as unknown as FriendDbg).friendship().state.hearts.fern = 5; });
  const door = await page.evaluate(() => (window.__debug as unknown as FriendDbg).village().houses.find(h => h.id === 'farmhouse')!.doorFront);
  const inside = await page.evaluate(() => (window.__debug as unknown as FriendDbg).village().houses.find(h => h.id === 'farmhouse')!.doorInside);
  await page.evaluate(([f, i]) => {
    const d = window.__debug as unknown as FriendDbg;
    const dx = f[0] - i[0], dz = f[2] - i[2], n = Math.hypot(dx, dz);
    d.teleport(f[0] + (dx / n) * 5 + 0.5, f[1], f[2] + (dz / n) * 5 + 0.5);
    d.setCamera(Math.atan2(-dx, -dz), 0.15);
  }, [door, inside] as const);
  await frames(page, 40);
  await shot(page, 'door-heart-1200x750');

  await page.evaluate(() => { const d = window.__debug as unknown as FriendDbg; d.giveItem(113, 3); d.friendship().open('bramble'); });
  await page.setViewportSize({ width: 320, height: 568 });
  await frames(page, 10);
  await shot(page, 'card-shopkeeper-320x568');
  await tapEl(page, '.vcard-close');
  await page.evaluate(() => (window.__debug as unknown as FriendDbg).friendship().open('willow'));
  await page.waitForTimeout(500);
  await shot(page, 'card-willow-320x568');
  await tapEl(page, '.vcard-close');
  await shot(page, 'hud-320x568');
});
