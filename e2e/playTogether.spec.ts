import { expect, test, type Page } from '@playwright/test';
import { BlockId } from '../src/core/blocks';
import { STAR_BLOCKS } from '../src/core/mythical';
import { HERO_KEY } from '../src/render/heroSetting';
import { gotoGame, URL, type Cell, type FarmDbg } from './helpers';

const V3 = 'blockpals.save.v3';
const LEDGER = 'blockpals.visitor.v1';
const url = URL + '&playtogether-test';
const platformY = 65;
const dig: Cell = [42, platformY, 41];
const refuse: Cell = [47, platformY, 40];
const gift: Cell = [42, platformY, 42];

interface VisitTest {
  feet(): Cell;
  heroes(): [string, string];
  block(cell: Cell): number;
  shownBlock(cell: Cell): number;
  request(action: 'dig', cell: Cell): boolean;
  result(): { id: number; accepted: boolean } | null;
}

declare global {
  interface Window {
    __visitTest: VisitTest;
    visitPad: { button: number; forward: boolean };
  }
}

async function grownUps(page: Page): Promise<void> {
  const hotspot = await page.getByRole('button', { name: 'Grown-ups', exact: true }).boundingBox();
  const { x, y, width, height } = hotspot!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  const sum = page.getByTestId('gate-sum');
  await expect(sum).toBeVisible();
  await page.mouse.up();
  const total = (await sum.innerText()).match(/\d+/g)!.map(Number).reduce((a, b) => a + b);
  for (const digit of String(total)) await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'OK', exact: true }).click();
}

async function injectCode(page: Page, code: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Visit test code' }).fill(code);
  await page.getByRole('button', { name: 'Read test code' }).click();
}

const storage = (page: Page) => page.evaluate(() =>
  Object.fromEntries(Object.keys(localStorage).sort().map(key => [key, localStorage.getItem(key)])));

const hostBlock = (page: Page, cell: Cell) => page.evaluate(c =>
  (window.__debug as unknown as FarmDbg).game.world.get(...c), cell);

async function pad(page: Page, button: number): Promise<void> {
  await page.evaluate(async index => {
    const frames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    window.visitPad.button = index;
    await frames();
    window.visitPad.button = -1;
    await frames();
  }, button);
}

for (const land of ['home', 'sky'] as const) {
  test(`play together in the ${land} with real WebRTC`, async ({ browser }) => {
    test.setTimeout(120_000);
    const hostContext = await browser.newContext({ hasTouch: true });
    const guestContext = await browser.newContext({ hasTouch: true });
    try {
      const host = await hostContext.newPage();
      const guest = await guestContext.newPage();
      await guest.addInitScript(() => {
        window.visitPad = { button: -1, forward: false };
        Object.defineProperty(navigator, 'getGamepads', {
          value: () => [{
            connected: true, index: 0, mapping: 'standard',
            axes: [0, window.visitPad.forward ? -1 : 0, 0, 0],
            buttons: Array.from({ length: 16 }, (_, i) => ({
              pressed: i === window.visitPad.button, value: i === window.visitPad.button ? 1 : 0,
            })),
          }],
        });
        for (const method of ['setItem', 'removeItem', 'clear'] as const) {
          const original = Storage.prototype[method];
          Object.defineProperty(Storage.prototype, method, {
            value(this: Storage, ...args: string[]) {
              if (this === localStorage && sessionStorage.getItem('watch-visit-writes') === 'yes') {
                const writes = JSON.parse(sessionStorage.getItem('visit-writes') ?? '[]');
                sessionStorage.setItem('visit-writes', JSON.stringify([...writes, [method, args[0]]]));
              }
              Reflect.apply(original, this, args);
            },
          });
        }
      });
      const baseSave = {
        version: 3, gen: 4, origin: [48, 48, 48], seed: 2026, edits: [], inventory: {}, order: [],
        player: { x: 122.5, y: 54, z: 122.5 }, savedAt: Date.now(), flags: { ledToVillage: true },
      };
      const sky: Record<string, string> = land === 'sky' ? {
        [V3]: JSON.stringify({ ...baseSave, wizard: {
          met: true, starBlocks: Object.fromEntries([...STAR_BLOCKS].map(id => [id, 1])),
        } }),
        'blockpals.land.v1': 'sky',
      } : {};
      await Promise.all([
        gotoGame(host, url, { ...sky, [HERO_KEY]: 'C' }),
        gotoGame(guest, url, { [HERO_KEY]: 'F', [V3]: JSON.stringify(baseSave), 'unrelated-key': 'Keep this too' }),
      ]);
      await Promise.all([host, guest].map(page => expect(page.locator('#loading')).toHaveCount(0, { timeout: 45_000 })));
      expect(await host.evaluate(() => (window.__debug as unknown as { land(): string }).land())).toBe(land);
      await host.evaluate(({ y, dirt, wood, stone, air }) => {
        const d = window.__debug as unknown as FarmDbg;
        for (let x = 35; x <= 49; x++) for (let z = 35; z <= 49; z++) {
          d.game.world.set(x, y - 1, z, dirt);
          d.game.world.set(x, y, z, air);
          d.game.world.set(x, y + 1, z, air);
        }
        d.game.world.set(42, y, 41, wood);
        d.game.world.set(47, y, 40, stone);
        if (!d.teleport(40.5, y, 40.5)) throw new Error('Fixture platform is blocked');
      }, { y: platformY, dirt: BlockId.Dirt, wood: BlockId.Wood, stone: BlockId.Stone, air: BlockId.Air });

      await grownUps(host);
      await host.getByRole('button', { name: 'Open my door', exact: true }).click();
      const firstCode = await host.getByTestId('visit-code').textContent();
      await grownUps(guest);
      await guest.getByRole('button', { name: 'Visit', exact: true }).click();
      // The hand-off must save a change made in the personal world before the visit starts.
      const guestEdit: Cell = [35, platformY, 36];
      await guest.evaluate(([x, y, z, id]) => (window.__debug as unknown as FarmDbg).game.world.set(x, y, z, id),
        [...guestEdit, BlockId.Bricks]);
      await injectCode(guest, firstCode!);
      const secondCode = await guest.getByTestId('visit-code').textContent();
      await host.getByRole('button', { name: 'Scan code 2', exact: true }).click();
      await injectCode(host, secondCode!);

      await expect(host.locator('#game canvas')).toHaveAttribute('data-remote-hero', 'F', { timeout: 35_000 });
      await expect.poll(() => guest.evaluate(() => window.__visitTest?.heroes())).toEqual(['F', 'C']);
      await expect(guest.getByRole('button', { name: 'Visit options' })).toBeVisible();
      expect(await guest.evaluate(() => window.__debug)).toBeUndefined();
      const personal = await storage(guest);
      expect(JSON.parse(personal[V3]!).edits).toContainEqual([...guestEdit, BlockId.Bricks]);
      await guest.evaluate(() => sessionStorage.setItem('watch-visit-writes', 'yes'));

      expect(await guest.evaluate(() => window.__visitTest.feet())).toEqual([42, platformY, 40]);
      await pad(guest, 0);
      await expect.poll(() => hostBlock(host, dig)).toBe(BlockId.Air);
      await expect.poll(() => guest.evaluate(() => window.__visitTest.result())).toEqual({ id: 1, accepted: true });
      await guest.getByRole('button', { name: /wood, 1/i }).click();
      await pad(guest, 1);
      await expect.poll(() => hostBlock(host, dig)).toBe(BlockId.Wood);
      await expect.poll(() => guest.evaluate(() => window.__visitTest.result())).toEqual({ id: 2, accepted: true });

      expect(await guest.evaluate(cell => window.__visitTest.request('dig', cell), refuse)).toBe(true);
      await expect.poll(() => guest.evaluate(() => window.__visitTest.result())).toEqual({ id: 3, accepted: false });
      await expect.poll(() => guest.evaluate(cell => window.__visitTest.shownBlock(cell), refuse)).toBe(BlockId.Stone);
      expect(await hostBlock(host, refuse)).toBe(BlockId.Stone);

      await host.evaluate(([x, y, z, air, wood]) => {
        const world = (window.__debug as unknown as FarmDbg).game.world;
        world.set(x, y, z - 1, air);
        world.set(x, y, z, wood);
      }, [...gift, BlockId.Air, BlockId.Wood]);
      await expect.poll(() => guest.evaluate(cell => window.__visitTest.block(cell), gift)).toBe(BlockId.Wood);
      await guest.evaluate(() => new Promise<void>(resolve => {
        window.visitPad.forward = true;
        const stopAtNextCell = () => {
          if (window.__visitTest.feet()[2] === 41) { window.visitPad.forward = false; resolve(); }
          else requestAnimationFrame(stopAtNextCell);
        };
        requestAnimationFrame(stopAtNextCell);
      }));
      await pad(guest, 0);
      await expect.poll(() => guest.evaluate(() => window.__visitTest.result())).toEqual({ id: 4, accepted: true });
      await expect.poll(() => hostBlock(host, gift)).toBe(BlockId.Air);

      await guest.getByRole('button', { name: 'Visit options' }).click();
      await guest.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      expect(await storage(guest)).toEqual(personal);
      if (land === 'home') await guest.getByRole('button', { name: 'End visit', exact: true }).click();
      else {
        // Exercise both the remote end of a visit and the retired game's old pagehide paths.
        await guest.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
        await guest.getByRole('button', { name: 'Back to my world' }).click();
      }
      await expect.poll(() => guest.evaluate(() => !!window.__debug)).toBe(true);
      expect(await storage(guest)).toEqual(personal);
      expect(await guest.evaluate(() => sessionStorage.getItem('visit-writes'))).toBeNull();

      await expect(host.getByRole('button', { name: 'Visit options' })).toBeHidden();
      const hostBag = () => host.evaluate(id => (window.__debug as unknown as FarmDbg).game.inventory.count(id), BlockId.Wood);
      await expect.poll(hostBag).toBe(1);
      expect((await storage(host))[LEDGER]).toBeUndefined();
      await host.reload();
      await expect.poll(() => host.evaluate(id => (window.__debug as unknown as FarmDbg | undefined)?.game.inventory.count(id), BlockId.Wood)).toBe(1);
    } finally {
      await Promise.all([hostContext.close(), guestContext.close()]);
    }
  });
}
