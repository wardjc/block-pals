import { test, expect, type Page } from '@playwright/test';
import { frames, ready, type Cell, type FarmDbg } from './helpers';

// The shops: sell, buy, reload, and the bag still holds exactly the same. Ids: dirt 2, glass 9,
// bread 111, egg 108, coin 124.
type ShopDbg = FarmDbg & {
  shop(): {
    isOpen: boolean; which: string; side: string; open(s: string): void;
    screenOf(s: string): { x: number; y: number } | null; position(s: string): { x: number; y: number; z: number };
  };
  entityAt(x: number, y: number): { type: string; id: number } | null;
  giveItem(id: number, n: number): void;
};
const dbg = <T>(page: Page, fn: (d: ShopDbg, a: string) => T, arg = ''): Promise<T> =>
  page.evaluate(([src, a]) => (new Function('d', 'a', `return (${src})(d, a);`))((window as unknown as { __debug: unknown }).__debug, a),
    [fn.toString(), arg] as const) as Promise<T>;
const bag = (page: Page) => dbg(page, d => Object.fromEntries(d.bag().map(s => [s.id, s.count])));

/** Turns the camera to the shopkeeper and gives the screen point of their middle, checked to pick them. */
async function lookAt(page: Page, shop: string): Promise<{ x: number; y: number }> {
  await page.evaluate(s => {
    const d = window.__debug as unknown as ShopDbg;
    const at = d.shop().position(s), me = d.playerPos();
    d.setCamera(Math.atan2(at.x - me.x, at.z - me.z), 0.5);
  }, shop);
  await frames(page, 30);
  const p = (await dbg(page, (d, s) => d.shop().screenOf(s), shop))!;
  expect(await dbg(page, (d, a) => { const [x, y] = a.split(','); return d.entityAt(Number(x), Number(y)); }, `${p.x},${p.y}`))
    .toEqual({ type: 'villager', id: shop === 'bramble' ? 0 : 1 });
  return p;
}

/** From the doorway a tap walks him over; a tap from close opens their card, and its coin the shop. */
async function visit(page: Page, shop: string, house: string): Promise<void> {
  const inside: Cell = await dbg(page, (d, h) => d.village().houses.find(o => o.id === h)!.doorInside, house);
  await page.evaluate(([x, y, z]) => (window.__debug as unknown as ShopDbg).teleport(x + 0.5, y, z + 0.5), inside);
  const far = await lookAt(page, shop);
  await page.touchscreen.tap(far.x, far.y);
  await expect.poll(() => page.evaluate(s => {
    const d = window.__debug as unknown as ShopDbg;
    const at = d.shop().position(s), me = d.playerPos();
    return Math.hypot(at.x - me.x, at.z - me.z);
  }, shop), { timeout: 30_000 }).toBeLessThan(2.6);
  expect(await dbg(page, d => d.shop().isOpen)).toBe(false);
  await page.waitForTimeout(600); // he has stopped, and the tap debounce has passed
  const near = await lookAt(page, shop);
  await page.touchscreen.tap(near.x, near.y);
  await expect(page.locator('.vcard-shop')).toBeVisible(); // the villager's card comes first
  await page.waitForTimeout(500);
  await page.locator('.vcard-shop').tap();
  await expect.poll(() => dbg(page, d => d.shop().isOpen)).toBe(true);
  await page.waitForTimeout(500); // past the opening tap's own click
}

async function tapEl(page: Page, selector: string): Promise<void> {
  await page.locator(selector).tap();
  await page.waitForTimeout(220); // past the screen's 150 ms debounce
}

test('sell, buy, reload: the bag is just as it was', async ({ page }) => {
  test.setTimeout(150_000); // two walks and a reload on a slow machine
  await ready(page);
  await dbg(page, d => { d.giveItem(108, 2); d.giveItem(2, 25); });

  await visit(page, 'bramble', 'bakery');
  await tapEl(page, '.shop-tab[data-side="sell"]');
  for (let i = 0; i < 2; i++) {
    await tapEl(page, '.shop-card[data-id="108"]');
    await tapEl(page, '.shop-tick');
  }
  await expect.poll(() => bag(page)).toMatchObject({ 124: 4 });
  await tapEl(page, '.shop-tab[data-side="buy"]');
  await tapEl(page, '.shop-card[data-id="111"]');
  expect((await bag(page))[124]).toBe(4); // a card alone buys nothing
  await tapEl(page, '.shop-tick');
  await expect.poll(() => bag(page)).toMatchObject({ 111: 1, 124: 2 });
  await tapEl(page, '.shop-close');

  await visit(page, 'pebble', 'shop');
  await tapEl(page, '.shop-tab[data-side="sell"]');
  await tapEl(page, '.shop-card[data-id="2"]');
  await tapEl(page, '.shop-tick');
  await tapEl(page, '.shop-tab[data-side="buy"]');
  await tapEl(page, '.shop-card[data-id="9"]');
  await tapEl(page, '.shop-tick');
  await expect.poll(() => bag(page)).toMatchObject({ 2: 15, 9: 4, 111: 1, 124: 1 });
  await tapEl(page, '.shop-close');

  const before = await bag(page);
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __debug?: unknown }).__debug, undefined, { timeout: 40_000 });
  await frames(page, 10);
  await expect.poll(() => bag(page), { timeout: 30_000 }).toEqual(before);
});
