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

/** Stands him inside the shopkeeper's house, two or so blocks off, and taps the shopkeeper. */
async function visit(page: Page, shop: string, house: string): Promise<void> {
  const inside: Cell = await dbg(page, (d, h) => d.village().houses.find(o => o.id === h)!.doorInside, house);
  await page.evaluate(([x, y, z, s]) => {
    const d = window.__debug as unknown as ShopDbg;
    d.teleport((x as number) + 0.5, y as number, (z as number) + 0.5);
    const at = d.shop().position(s as string);
    d.setCamera(Math.atan2(at.x - ((x as number) + 0.5), at.z - ((z as number) + 0.5)), 0.5);
  }, [...inside, shop] as const);
  await frames(page, 30);
  const p = (await dbg(page, (d, s) => d.shop().screenOf(s), shop))!;
  expect(await dbg(page, (d, a) => { const [x, y] = a.split(','); return d.entityAt(Number(x), Number(y)); }, `${p.x},${p.y}`))
    .toEqual({ type: 'shop', id: shop === 'bramble' ? 0 : 1 });
  await page.touchscreen.tap(p.x, p.y);
  await expect.poll(() => dbg(page, d => d.shop().isOpen)).toBe(true);
  await page.waitForTimeout(500); // past the opening tap's own click
}

async function tapEl(page: Page, selector: string): Promise<void> {
  await page.locator(selector).tap();
  await page.waitForTimeout(220); // past the screen's 150 ms debounce
}

test('sell, buy, reload: the bag is just as it was', async ({ page }) => {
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
  await page.waitForFunction(() => !!(window as unknown as { __debug?: unknown }).__debug);
  await expect.poll(() => bag(page)).toEqual(before);
});
