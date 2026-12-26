import { expect as baseExpect, test, type Page, type CDPSession } from '@playwright/test';
import { BlockId } from '../src/core/blocks';
import { STAR_BLOCKS } from '../src/core/mythical';
import { CreatureType, type Creature } from '../src/net/creatures';
import { HERO_KEY } from '../src/render/heroSetting';
import { frames, gotoGame, URL, type Cell, type FarmDbg } from './helpers';

/** Two games at once on a computer with no graphics card: a restart alone can take ten seconds. */
const expect = baseExpect.configure({ timeout: 45_000 });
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
  creatures(): readonly Creature[];
  creatureScreen(key: number): { x: number; y: number } | null;
  screen(x: number, y: number, z: number): { x: number; y: number };
  pick(x: number, y: number): { hit: { cell: Cell; normal: Cell } | null; entity: { type: string; id: number } | null };
  yaw(): number;
  stacks(): Array<{ id: number; count: number }>;
  result(): { id: number; accepted: boolean } | null;
}

declare global {
  interface Window {
    __visitTest: VisitTest;
    visitLink: (online: boolean) => void;
    visitPad: { button: number; forward: boolean };
  }
}

async function grownUps(page: Page): Promise<void> {
  const hotspot = await page.getByRole('button', { name: 'Grown-ups', exact: true }).boundingBox();
  const { x, y, width, height } = hotspot!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  const sum = page.getByTestId('gate-sum');
  await expect(sum).toBeVisible({ timeout: 20_000 });
  await page.mouse.up();
  const total = (await sum.innerText()).match(/\d+/g)!.map(Number).reduce((a, b) => a + b);
  for (const digit of String(total)) await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'OK', exact: true }).click();
}

async function injectCode(page: Page, code: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Visit test code' }).fill(code);
  await page.getByRole('button', { name: 'Read test code' }).click();
}

async function connect(host: Page, guest: Page, beforeAnswer?: () => Promise<void>): Promise<void> {
  await grownUps(host);
  await host.getByRole('button', { name: 'Open my door', exact: true }).click();
  const firstCode = await host.getByTestId('visit-code').textContent();
  await grownUps(guest);
  await guest.getByRole('button', { name: 'Visit', exact: true }).click();
  await beforeAnswer?.();
  await injectCode(guest, firstCode!);
  await expect(guest.getByRole('button', { name: 'Back to my world' })).toBeVisible();
  const secondCode = await guest.getByTestId('visit-code').textContent();
  await host.getByRole('button', { name: 'Scan code 2', exact: true }).click();
  await injectCode(host, secondCode!);
  await expect(host.locator('#game canvas')).toHaveAttribute('data-remote-hero', 'F', { timeout: 35_000 });
  await expect.poll(() => guest.evaluate(() => window.__visitTest?.heroes())).toEqual(['F', 'C']);
  await expect(guest.getByRole('button', { name: 'Visit options' })).toBeVisible();
}

const hostBag = (page: Page) => page.evaluate(id =>
  (window.__debug as unknown as FarmDbg | undefined)?.game.inventory.count(id), BlockId.Wood);

async function platform(host: Page): Promise<void> {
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
}

async function touchAt(guest: Page, cell: Cell, top = false) {
  const point = await guest.evaluate(([x, y, z, top]) =>
    window.__visitTest.screen(x + 0.5, y + (top ? 1 : 0.5), z + (top ? 0.5 : 0)), [...cell, top] as const);
  const hit = await guest.evaluate(({ x, y }) => window.__visitTest.pick(x, y), point);
  expect(hit.entity).toBeNull();
  expect(hit.hit?.cell).toEqual(cell);
  if (top) expect(hit.hit?.normal).toEqual([0, 1, 0]);
  return point;
}

function finger(cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', point?: { x: number; y: number }) {
  return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
}

async function touchBuild(guest: Page, cdp: CDPSession, host: Page): Promise<void> {
  const touchWood: Cell = [43, platformY, 43];
  await guest.getByRole('button', { name: 'Hand', exact: true }).click();
  const ground = await touchAt(guest, [43, platformY - 1, 42], true);
  await guest.touchscreen.tap(ground.x, ground.y);
  await expect.poll(() => guest.evaluate(() => window.__visitTest.feet())).toEqual([43, platformY, 42]);
  await host.evaluate(([x, y, z, id]) => (window.__debug as unknown as FarmDbg).game.world.set(x, y, z, id),
    [...touchWood, BlockId.Wood]);
  await expect.poll(() => guest.evaluate(cell => window.__visitTest.block(cell), touchWood)).toBe(BlockId.Wood);

  const block = await touchAt(guest, touchWood);
  await finger(cdp, 'touchStart', block);
  await expect.poll(() => hostBlock(host, touchWood)).toBe(BlockId.Air);
  await finger(cdp, 'touchEnd');
  await expect.poll(() => guest.evaluate(() => window.__visitTest.result())).toEqual({ id: 5, accepted: true });
  await guest.getByRole('button', { name: /wood, 2/i }).click();

  const top = await touchAt(guest, [43, platformY - 1, 43], true);
  await guest.touchscreen.tap(top.x, top.y);
  await expect.poll(() => hostBlock(host, touchWood)).toBe(BlockId.Wood);
  await expect.poll(() => guest.evaluate(() => window.__visitTest.result())).toEqual({ id: 6, accepted: true });

  const yaw = () => guest.evaluate(() => window.__visitTest.yaw());
  const before = await yaw();
  await finger(cdp, 'touchStart', { x: 600, y: 300 });
  await finger(cdp, 'touchMove', { x: 710, y: 330 });
  await finger(cdp, 'touchEnd');
  await expect.poll(yaw).not.toBeCloseTo(before);
  expect(await guest.evaluate(() => window.__visitTest.feet())).toEqual([43, platformY, 42]);
  const afterDrag = await yaw();
  await guest.keyboard.down('ArrowRight');
  await expect.poll(yaw).not.toBeCloseTo(afterDrag);
  await guest.keyboard.up('ArrowRight');
}

async function petMovingAnimal(host: Page, guest: Page): Promise<void> {
  const relocate = (z: number) => host.evaluate(({ y, z }) => {
    const d = window.__debug as unknown as { game: { herd: { animals: { id: number; x: number; y: number; z: number; stuckFor: number }[] } } };
    const animal = d.game.herd.animals[0];
    Object.assign(animal, { x: 43.5, y, z, stuckFor: 0 });
    return animal.id;
  }, { y: platformY, z });
  const id = await relocate(42.5);
  const row = () => guest.evaluate(id =>
    window.__visitTest.creatures().find(c => c[0] === 0 && c[1] === id), id);
  await expect.poll(async () => (await row())?.[7]).toBe(42.5 * 32);
  const key = id * 8 + CreatureType.Animal;
  const shown = () => guest.evaluate(key => window.__visitTest.creatureScreen(key), key);
  await expect.poll(shown).not.toBeNull();
  const first = await shown();
  await relocate(42.0);
  await expect.poll(async () => (await row())?.[7]).toBe(42.0 * 32);
  await expect.poll(shown).not.toEqual(first);
  await expect.poll(async () => {
    const p = await shown();
    return p && guest.evaluate(({ x, y }) => window.__visitTest.pick(x, y).entity, p);
  }).toEqual({ type: 'animal', id: key });
  const p = (await shown())!;
  await guest.touchscreen.tap(p.x, p.y);
  await expect.poll(() => guest.evaluate(() => window.__visitTest.result())).toEqual({ id: 2, accepted: true });
  await expect.poll(async () => (await row())?.[4]).toBe(4);
  expect(await guest.evaluate(() => window.__visitTest.stacks())).toEqual([{ id: BlockId.Wood, count: 1 }]);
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
    test.setTimeout(360_000);
    const hostContext = await browser.newContext({ hasTouch: true });
    const guestContext = await browser.newContext({ hasTouch: true });
    try {
      const host = await hostContext.newPage();
      const guest = await guestContext.newPage();
      await guest.addInitScript(() => {
        window.visitPad = { button: -1, forward: false };
        if (sessionStorage.getItem('watch-visit-writes') === 'yes') {
          // The visit is over and this is the very start of the visitor's own game: what did the visit leave behind?
          sessionStorage.setItem('at-return', JSON.stringify({ ...localStorage }));
          sessionStorage.setItem('watch-visit-writes', 'no');
        }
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
      await platform(host);
      const guestEdit: Cell = [35, platformY, 36];
      await connect(host, guest, () =>
        guest.evaluate(([x, y, z, id]) => (window.__debug as unknown as FarmDbg).game.world.set(x, y, z, id),
          [...guestEdit, BlockId.Bricks]));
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

      if (land === 'home') await touchBuild(guest, await guestContext.newCDPSession(guest), host);
      if (land === 'sky') {
        await host.evaluate(() => {
          Object.defineProperty(document, 'hidden', { configurable: true, value: true });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await expect(guest.getByRole('heading', { name: 'Taking a little rest' })).toBeVisible();
        await host.evaluate(() => {
          Object.defineProperty(document, 'hidden', { configurable: true, value: false });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await expect(guest.getByRole('heading', { name: 'Taking a little rest' })).toBeHidden();
      }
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
      expect(JSON.parse((await guest.evaluate(() => sessionStorage.getItem('at-return')))!)).toEqual(personal);
      expect(await guest.evaluate(() => sessionStorage.getItem('visit-writes'))).toBeNull();

      await expect(host.getByRole('button', { name: 'Visit options' })).toBeHidden();
      await expect.poll(() => hostBag(host)).toBe(1);
      expect((await storage(host))[LEDGER]).toBeUndefined();
      await host.reload();
      await expect.poll(() => host.evaluate(id => (window.__debug as unknown as FarmDbg | undefined)?.game.inventory.count(id), BlockId.Wood),
        { timeout: 45_000 }).toBe(1);
    } finally {
      await Promise.all([hostContext.close(), guestContext.close()]);
    }
  });
}

async function watchLink(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const NativePeer = window.RTCPeerConnection;
    const peers = new Set<RTCPeerConnection>();
    let online = true;
    window.RTCPeerConnection = class extends NativePeer {
      constructor(config?: RTCConfiguration) {
        super(config);
        peers.add(this);
      }

      override get connectionState(): RTCPeerConnectionState {
        return online ? super.connectionState : 'disconnected';
      }
    };
    window.visitLink = value => {
      online = value;
      for (const peer of peers) peer.dispatchEvent(new Event('connectionstatechange'));
    };
  });
}

for (const ending of ['drop', 'arch', 'visitor closes', 'host crashes', 'reset'] as const) {
  test(`play together ends cleanly after ${ending}`, async ({ browser }) => {
    test.setTimeout(360_000);
    const hostContext = await browser.newContext({ hasTouch: true });
    const guestContext = await browser.newContext({ hasTouch: true });
    try {
      let host = await hostContext.newPage();
      const guest = await guestContext.newPage();
      if (ending === 'drop') await Promise.all([watchLink(host), watchLink(guest)]);
      await Promise.all([gotoGame(host, url, { [HERO_KEY]: 'C' }), gotoGame(guest, url, { [HERO_KEY]: 'F' })]);
      await Promise.all([host, guest].map(page => expect(page.locator('#loading')).toHaveCount(0, { timeout: 45_000 })));
      await platform(host);
      await connect(host, guest);
      expect(await guest.evaluate(cell => window.__visitTest.request('dig', cell), dig)).toBe(true);
      await expect.poll(() => guest.evaluate(() => window.__visitTest.result())).toEqual({ id: 1, accepted: true });
      expect(await hostBag(host)).toBe(0);

      if (ending === 'drop') {
        await petMovingAnimal(host, guest);
        await guest.evaluate(() => {
          Object.defineProperty(document, 'hidden', { configurable: true, value: true });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        expect(await guest.evaluate(cell => window.__visitTest.request('dig', cell), refuse)).toBe(false);
        await host.evaluate(([x, y, z, id]) => (window.__debug as unknown as FarmDbg).game.world.set(x, y, z, id),
          [...refuse, BlockId.Bricks]);
        await expect.poll(() => guest.evaluate(cell => window.__visitTest.block(cell), refuse)).toBe(BlockId.Bricks);
        await guest.evaluate(() => {
          Object.defineProperty(document, 'hidden', { configurable: true, value: false });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        const link = (online: boolean) => Promise.all([host, guest].map(page =>
          page.evaluate(value => window.visitLink(value), online)));
        await link(false);
        await expect(guest.getByRole('heading', { name: 'Finding the other game' })).toBeVisible();
        expect(await hostBag(host)).toBe(0);
        await link(true);
        await expect(guest.getByRole('heading', { name: 'Finding the other game' })).toBeHidden();
        await link(false);
        await expect(guest.getByRole('heading', { name: 'Finding the other game' })).toBeVisible();
        await expect(guest.getByRole('heading', { name: 'Visit finished' })).toBeVisible({ timeout: 40_000 });
      } else if (ending === 'arch') {
        await expect(guest.getByRole('button', { name: 'Home', exact: true })).toBeHidden();
        await host.evaluate(() => {
          const d = window.__debug as unknown as FarmDbg & { winStars(n: number): void; arch(): { cell: Cell } };
          d.winStars(8);
          const [x, y, z] = d.arch().cell;
          for (const dz of [-5, 5, -4, 4, -3, 3]) {
            if (d.teleport(x + 0.5, y, z + 0.5 + dz)) {
              d.setCamera(dz < 0 ? 0 : Math.PI, 0.3);
              return;
            }
          }
          throw new Error('Could not stand near the arch');
        });
        await frames(host, 15);
        const point = await host.evaluate(() => (window.__debug as unknown as { arch(): { screen: { x: number; y: number } } }).arch().screen);
        await expect.poll(() => host.evaluate(p =>
          (window.__debug as unknown as { entityAt(x: number, y: number): { type: string } }).entityAt(p.x, p.y)?.type,
        point)).toBe('arch');
        await host.touchscreen.tap(point.x, point.y);
        await expect(guest.getByRole('heading', { name: 'Through the arch' })).toBeVisible({ timeout: 25_000 });
        await guest.getByRole('button', { name: 'Scan code 1' }).click();
        await expect(guest.getByRole('textbox', { name: 'Visit test code' })).toBeVisible({ timeout: 45_000 });
        await expect.poll(() => host.evaluate(() => (window.__debug as unknown as { land(): string } | undefined)?.land())).toBe('sky');
        await expect(host.locator('#loading')).toHaveCount(0, { timeout: 45_000 });
        await grownUps(host);
        await host.getByRole('button', { name: 'Open my door', exact: true }).click();
        await expect(host.getByTestId('visit-code')).toBeAttached();
        await host.getByRole('button', { name: 'Close', exact: true }).click();
      } else if (ending === 'visitor closes') {
        await guest.close();
      } else if (ending === 'reset') {
        // Ending the visit must never write the old world back over a fresh start.
        await grownUps(host);
        await host.getByRole('button', { name: 'Reset progress', exact: true }).click();
        await host.getByRole('button', { name: 'Yes, reset everything', exact: true }).click();
        await expect(async () => expect(await hostBlock(host, refuse)).toBe(BlockId.Air)).toPass({ timeout: 60_000 });
        expect(await hostBag(host)).toBe(0);
        expect((await storage(host))[LEDGER]).toBeUndefined();
        await expect(guest.getByRole('heading', { name: 'Visit finished' })).toBeVisible({ timeout: 70_000 });
        return;
      } else {
        // The bag is written down with the autosave, so both survive the crash together.
        await expect.poll(async () => (await storage(host))[LEDGER], { timeout: 20_000 }).toBeDefined();
        const cdp = await hostContext.newCDPSession(host);
        const crashed = host.waitForEvent('crash');
        void cdp.send('Page.crash').catch(() => {});
        await crashed;
        host = await hostContext.newPage();
        await gotoGame(host, url);
        await expect(guest.getByRole('heading', { name: 'Visit finished' })).toBeVisible({ timeout: 70_000 });
      }

      await expect(host.getByRole('button', { name: 'Visit options' })).toBeHidden({ timeout: 70_000 });
      await expect.poll(() => hostBag(host)).toBe(1);
      expect((await storage(host))[LEDGER]).toBeUndefined();
      await host.reload();
      await expect.poll(() => hostBag(host)).toBe(1);
    } finally {
      await Promise.all([hostContext.close(), guestContext.close()]);
    }
  });
}
