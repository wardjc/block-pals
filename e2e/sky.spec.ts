/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page } from '@playwright/test';
import { clipKey } from '../src/audio/voiceKey';
import { LINES } from '../src/content/lines';
import { STAR_BLOCKS } from '../src/core/mythical';
import { frames, gotoGame, URL, walkTo, type Cell } from './helpers';

// The sky islands (spec 2026-12-22): the star arch, the trip there and back, and what is saved where.
const V3 = 'blockpals.save.v3', SKY = 'blockpals.sky.v1', LAND = 'blockpals.land.v1';
const STARS = [...STAR_BLOCKS];
const PLANKS = 8;

const ev = <T>(page: Page, fn: (d: any, arg: any) => T, arg?: unknown): Promise<T> =>
  page.evaluate(([src, a]) => (new Function('d', 'a', `return (${src})(d, a);`))((window as any).__debug, a), [fn.toString(), arg] as const) as Promise<T>;

/** A home save with `stars` kinds of Star block won, some planks, one edit up in the air and a growing plant. */
const homeSave = (stars: number, over: object = {}): string => JSON.stringify({
  version: 3, gen: 4, origin: [48, 48, 48], seed: 2026, edits: [[100, 60, 100, PLANKS]], inventory: { [PLANKS]: 5 }, order: [PLANKS],
  player: { x: 122.5, y: 54, z: 122.5 }, savedAt: Date.now() - 1000, flags: { ledToVillage: true, hints: [] },
  wizard: { met: true, gift: true, starBlocks: Object.fromEntries(STARS.slice(0, stars).map(id => [id, 1])) }, ...over,
});

async function inLand(page: Page, land: 'home' | 'sky'): Promise<void> {
  await page.waitForFunction(l => (window as any).__debug?.land?.() === l && !document.getElementById('loading'), land, { timeout: 90_000 });
  await frames(page, 10);
}
async function start(page: Page, storage: Record<string, string>, land: 'home' | 'sky' = 'home', url = URL): Promise<void> {
  await gotoGame(page, url, storage);
  await inLand(page, land);
}
const key = (page: Page, k: string): Promise<string | null> => page.evaluate(n => localStorage.getItem(n), k);
const json = async (page: Page, k: string): Promise<any> => JSON.parse((await key(page, k))!);

/** Stands him a few steps in front of the arch, looking at it. */
async function faceArch(page: Page, back = 5): Promise<void> {
  const ok = await ev<boolean>(page, (d, n) => {
    const [x, y, z] = d.arch().cell;
    for (const dz of [-n, n, -n + 1, n - 1, -n + 2, n - 2]) {
      if (d.teleport(x + 0.5, y, z + 0.5 + dz)) { d.setCamera(dz < 0 ? 0 : Math.PI, 0.3); return true; }
    }
    return false;
  }, back);
  expect(ok).toBe(true);
  await frames(page, 30);
}
/** A real touch tap on the arch's own stone. */
async function tapArch(page: Page): Promise<void> {
  const p = await ev<{ x: number; y: number }>(page, d => d.arch().screen);
  expect(await ev(page, (d, a) => d.entityAt(a.x, a.y), p)).toMatchObject({ type: 'arch' });
  await page.touchscreen.tap(p.x, p.y);
}
/** Digs a block as the game does, in reach of him, and says which. */
async function digOne(page: Page): Promise<Cell> {
  const cell = await ev<Cell>(page, d => {
    const p = d.playerPos();
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 1], [1, 2]]) {
      const x = Math.floor(p.x) + dx, z = Math.floor(p.z) + dz, y = d.game.world.topSolidY(x, z);
      if (Math.abs(y + 1 - p.y) > 1.5) continue;
      d.game.applyIntent({ kind: 'dig', cell: [x, y, z] });
      if (d.game.world.get(x, y, z) === 0) return [x, y, z];
    }
    return null as unknown as Cell;
  });
  expect(cell, 'a block he can dig').not.toBeNull();
  return cell;
}
const bagTotal = (page: Page): Promise<number> => ev(page, d => d.bag().reduce((n: number, s: any) => n + s.count, 0));

test.describe('the star arch', () => {
  test('with seven stars it stays shut and Pip says what to do; the ground beside it still works', async ({ page }) => {
    test.setTimeout(180_000);
    await start(page, { [V3]: homeSave(7) });
    await faceArch(page);
    expect(await ev(page, d => [d.arch().open, d.arch().stars.filter(Boolean).length])).toEqual([false, 7]);
    await page.evaluate(() => (window as any).__debug.resumeAudio());
    await tapArch(page);
    await expect.poll(() => ev<string>(page, d => d.voiceLast().key).then(k => LINES.archUnlit.some(l => clipKey('pip', l) === k)), { timeout: 20_000 }).toBe(true);
    await page.waitForTimeout(1500);
    expect(await ev(page, d => [d.land(), d.arch().going, d.arch().waiting])).toEqual(['home', false, false]);
    expect(await key(page, LAND)).toBeNull();
    // The ground in front of it is still ground, and the open middle of an unlit arch lets a tap through.
    const taps = await ev<any[]>(page, d => {
      const [x, y, z] = d.arch().cell, p = d.playerPos(), side = Math.sign(p.z - z);
      return [[x + 0.5, y, z + 0.5 + side * 2.5], [x + 0.5, y + 1.5, z + 0.5]].map(c => { const s = d.screenOf(...c); return d.entityAt(s.x, s.y)?.type ?? null; });
    });
    expect(taps).not.toContain('arch');
  });

  test('eight stars: to the sky, dig, reload, home again; the bag is shared and home is untouched', async ({ page }) => {
    test.setTimeout(300_000);
    await start(page, { [V3]: homeSave(7) });
    await ev(page, d => d.winStars(8));
    expect(await ev(page, d => d.arch().open)).toBe(true);
    await faceArch(page);
    // The home save exactly as it was when he left: kept at the moment the marker is written.
    await page.evaluate(([land, v3]) => {
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k === land) real.call(sessionStorage, 'left', localStorage.getItem(v3)!);
        real.call(this, k, v);
      };
    }, [LAND, V3] as const);
    await tapArch(page);
    await inLand(page, 'sky');
    const home = JSON.parse((await page.evaluate(() => sessionStorage.getItem('left')))!);
    expect(home.edits).toEqual([[100, 60, 100, PLANKS]]);
    expect(await key(page, LAND)).toBe('sky:1');
    expect(await ev(page, d => [d.herd().length, d.dinos().length > 0, d.arch().open])).toEqual([0, true, true]);
    const before = await bagTotal(page);
    const hole = await digOne(page);
    await expect.poll(() => bagTotal(page)).toBe(before + 1);
    await ev(page, d => d.saveNow());
    await page.reload();
    await inLand(page, 'sky');
    expect(await ev(page, (d, c) => d.game.world.get(...(c as Cell)), hole)).toBe(0);
    expect(await bagTotal(page)).toBe(before + 1);
    expect((await json(page, SKY)).edits).toEqual([[...hole, 0]]);
    const during = await json(page, V3);
    for (const f of ['edits', 'player', 'animals', 'crops', 'trees', 'savedAt', 'seed']) expect(during[f], f).toEqual(home[f]);

    await faceArch(page, 4);
    await tapArch(page);
    await inLand(page, 'home');
    expect(await key(page, LAND)).toBe('home:2');
    expect(await bagTotal(page)).toBe(before + 1);
    expect(await ev(page, d => d.game.world.get(100, 60, 100))).toBe(PLANKS);
    expect((await json(page, V3)).edits).toEqual(home.edits);
    const beside = await ev<number>(page, d => { const p = d.playerPos(), c = d.arch().cell; return Math.hypot(p.x - c[0] - 0.5, p.z - c[2] - 0.5); });
    expect(beside).toBeLessThan(3);
  });

  test('he builds over the arrival spot, and still arrives safely', async ({ page }) => {
    test.setTimeout(240_000);
    await start(page, { [V3]: homeSave(8), [LAND]: 'sky' }, 'sky');
    const at = await ev<Cell>(page, d => { const p = d.playerPos(); return [Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)]; });
    const edits = [];
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) for (let y = 0; y < 3; y++) edits.push([at[0] + x, at[1] + y, at[2] + z, PLANKS]);
    await page.evaluate(([k, e]) => {
      const s = JSON.parse(localStorage.getItem(k as string)!);
      Object.defineProperty(Storage.prototype, 'setItem', { value: () => { throw new Error('leaving'); }, configurable: true }); // this page's own last save must not undo it
      const f = document.createElement('iframe'); document.body.append(f);
      f.contentWindow!.localStorage.setItem(k as string, JSON.stringify({ ...s, edits: e }));
    }, [SKY, edits] as const);
    await page.reload();
    await inLand(page, 'sky');
    await frames(page, 30);
    const now = await ev<any>(page, d => {
      const p = d.playerPos(), x = Math.floor(p.x), y = Math.floor(p.y + 0.01), z = Math.floor(p.z);
      return { feet: d.game.world.get(x, y, z), head: d.game.world.get(x, y + 1, z), ground: d.game.world.get(x, y - 1, z) };
    });
    expect((await json(page, SKY)).edits).toHaveLength(27);
    expect([now.feet, now.head]).toEqual([0, 0]);
    expect(now.ground).not.toBe(0);
    await faceArch(page, 4); // and the way home still works
    await tapArch(page);
    await inLand(page, 'home');
  });
});

test('a tap on a dinosaur pats it: hearts, and nothing leaves or enters the bag', async ({ page }) => {
  test.setTimeout(180_000);
  await start(page, { [V3]: homeSave(8), [LAND]: 'sky' }, 'sky');
  const bag = await ev(page, d => d.bag());
  await expect(async () => {
    const p = await ev<{ x: number; y: number } | null>(page, d => {
      const r = d.dinos()[0];
      for (const [dx, dz] of [[0, 3], [3, 0], [-3, 0], [0, -3], [2, 2]]) {
        const x = Math.floor(r.x) + dx, z = Math.floor(r.z) + dz, y = d.game.world.topSolidY(x, z) + 1;
        if (Math.abs(y - r.y) < 2 && d.teleport(x + 0.5, y, z + 0.5)) { d.setCamera(Math.atan2(r.x - x - 0.5, r.z - z - 0.5), 0.4); return true as any; }
      }
      return null;
    });
    expect(p).not.toBeNull();
    await frames(page, 8);
    const at = await ev<{ x: number; y: number }>(page, d => { const r = d.dinos()[0]; return d.screenOf(r.x, r.y + 0.8, r.z); });
    await page.touchscreen.tap(at.x, at.y);
    await expect.poll(() => ev<number>(page, d => d.stats().particles), { timeout: 3000, intervals: [50] }).toBeGreaterThan(0);
  }).toPass({ timeout: 60_000 });
  expect(await ev(page, d => d.bag())).toEqual(bag);
});

test.describe('when something goes wrong', () => {
  test('the app is closed in the middle of the trip: he is in one land or the other, with everything', async ({ page, context }) => {
    test.setTimeout(240_000);
    await start(page, { [V3]: homeSave(8) });
    await faceArch(page);
    await tapArch(page);
    await page.waitForFunction(() => (window as any).__debug.arch().going, undefined, { timeout: 30_000 });
    await page.close({ runBeforeUnload: false });
    const again = await context.newPage();
    await again.goto(URL);
    await again.waitForFunction(() => !!(window as any).__debug && !document.getElementById('loading'), undefined, { timeout: 90_000 });
    const land = await ev<string>(again, d => d.land());
    expect(((await key(again, LAND)) ?? 'home').split(':')[0]).toBe(land);
    expect(await ev(again, d => d.game.inventory.count(8))).toBe(5);
    expect((await json(again, V3)).edits).toEqual([[100, 60, 100, PLANKS]]);
    if (land === 'sky') { await faceArch(again, 4); await tapArch(again); await inLand(again, 'home'); }
    expect(await ev(again, d => d.game.world.get(100, 60, 100))).toBe(PLANKS);
  });

  test('storage full in the sky: nothing is lost, neither save is ahead, and it saves again when there is room', async ({ page }) => {
    test.setTimeout(240_000);
    await start(page, { [V3]: homeSave(8), [LAND]: 'sky' }, 'sky');
    await ev(page, d => d.saveNow());
    const before = [await key(page, SKY), await key(page, V3)];
    await page.evaluate(k => {
      const real = Storage.prototype.setItem;
      (window as any).__room = false;
      Storage.prototype.setItem = function (n: string, v: string) {
        if (n === k && !(window as any).__room) throw new DOMException('full', 'QuotaExceededError');
        real.call(this, n, v);
      };
    }, V3);
    const hole = await digOne(page);
    await ev(page, d => d.saveNow());
    expect([await key(page, SKY), await key(page, V3)]).toEqual(before);
    // He cannot travel without a save, so he stays, and the picture comes back.
    await faceArch(page, 4);
    await tapArch(page);
    await page.waitForFunction(() => (window as any).__debug.arch().going, undefined, { timeout: 30_000 });
    await page.waitForFunction(() => !(window as any).__debug.arch().going, undefined, { timeout: 30_000 });
    expect(await ev(page, d => d.land())).toBe('sky');
    expect(await key(page, LAND)).toBe('sky');
    await page.evaluate(() => { (window as any).__room = true; });
    await ev(page, d => d.saveNow());
    expect((await json(page, SKY)).edits).toEqual([[...hole, 0]]);
    expect((await json(page, V3)).edits).toEqual([[100, 60, 100, PLANKS]]);
  });

  for (const how of ['make', 'start']) {
    test(`the sky fails (${how}): home opens, the marker is put right, and it does not loop`, async ({ page }) => {
      test.setTimeout(180_000);
      let loads = 0;
      page.on('load', () => loads++);
      await start(page, { [V3]: homeSave(8), [LAND]: 'sky:1' }, 'home', `${URL}&skyfail=${how}`);
      expect(await key(page, LAND)).toBe('home:1');
      expect(await ev(page, d => [d.game.world.get(100, 60, 100), d.game.inventory.count(8)])).toEqual([PLANKS, 5]);
      await page.waitForTimeout(3000);
      expect(loads).toBeLessThanOrEqual(how === 'make' ? 1 : 2);
      expect(await ev(page, d => d.land())).toBe('home');
    });
  }

  test('two tabs: one goes through the arch and back, the other follows; bag, home and sky are all intact', async ({ page, context }) => {
    test.setTimeout(400_000);
    await start(page, { [V3]: homeSave(8) });
    const other = await context.newPage();
    await other.goto(URL);
    await inLand(other, 'home');
    await page.bringToFront();
    await faceArch(page);
    await tapArch(page);
    await inLand(page, 'sky');
    await inLand(other, 'sky');
    await page.bringToFront();
    const had = await bagTotal(page);
    const hole = await digOne(page);
    await ev(page, d => d.saveNow());
    await faceArch(page, 4);
    await tapArch(page);
    await inLand(page, 'home');
    await inLand(other, 'home');
    await ev(other, d => d.saveNow());
    expect(await bagTotal(page)).toBe(had + 1);
    const v3 = await json(page, V3);
    expect(v3.edits).toEqual([[100, 60, 100, PLANKS]]);
    expect(Object.values(v3.inventory as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(had + 1);
    expect((await json(page, SKY)).edits).toEqual([[...hole, 0]]);
  });
});

test.describe('the Home button in the sky', () => {
  /** Digs away every bridge and the middle of the cloud steps, as he could block by block. */
  const cut = (page: Page): Promise<void> => ev(page, d => {
    const w = d.game.world, s = d.sky(), { bottom: b, top: t, width } = s.stairs;
    for (const r of s.bridges) for (const [x, , z] of r.cells) for (let y = 2; y < 60; y++) w.set(x, y, z, 0);
    const mx = Math.round((b[0] + t[0]) / 2), mz = Math.round((b[2] + t[2]) / 2), n = width + 2;
    for (let x = mx - n; x <= mx + n; x++) for (let z = mz - n; z <= mz + n; z++) for (let y = 2; y < t[1]; y++) if (w.get(x, y, z) === w.get(0, 1, 0)) w.set(x, y, z, 0);
  });
  const toArch = (page: Page): Promise<number> => ev(page, d => { const p = d.playerPos(), c = d.arch().cell; return Math.hypot(p.x - c[0] - 0.5, p.z - c[2] - 0.5) + Math.abs(p.y - c[1]); });

  test('with the bridges and steps cut away it brings him back to the arch, from an island and from the cloud floor', async ({ page }) => {
    test.setTimeout(240_000);
    await start(page, { [V3]: homeSave(8), [LAND]: 'sky' }, 'sky');
    await cut(page);
    const button = page.locator('.home-btn');
    for (const from of ['island', 'floor', 'dug'] as const) {
      if (from === 'dug') await ev(page, d => { // the ground in front of the arch dug away on both sides
        const [x, y, z] = d.arch().cell;
        for (let dx = -3; dx <= 3; dx++) for (const dz of [-3, -2, -1, 1, 2, 3]) for (let k = 1; k <= 3; k++) d.game.world.set(x + dx, y - k, z + dz, 0);
      });
      expect(await ev(page, (d, f) => { const c = f === 'floor' ? [5, 2, 5] : d.sky().islands[2].centre; return d.teleport(c[0] + 0.5, c[1], c[2] + 0.5); }, from), from).toBe(true);
      await expect(button).toBeVisible();
      await button.tap();
      await expect.poll(() => toArch(page), { timeout: 20_000 }).toBeLessThan(2);
      await expect.poll(() => ev(page, d => d.home().fading), { timeout: 20_000 }).toBe(false);
      await expect(button).toBeHidden(); // he is by the arch and can walk to it
      expect(await ev(page, d => d.land())).toBe('sky');
    }
    expect(await key(page, LAND)).toBe('sky');
    await tapArch(page); // and from there he can really go home
    await inLand(page, 'home');
  });

  for (const [w, h] of [[1280, 800], [1024, 600], [800, 450], [667, 375], [568, 320], [600, 900], [375, 667]] as const) {
    test(`it covers no other control at ${w}x${h}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: w, height: h });
      await start(page, { [V3]: homeSave(8), [LAND]: 'sky' }, 'sky');
      await ev(page, d => { for (let id = 100; id <= 110; id++) d.giveItem(id, 3); d.selectStack(104); }); // a full bar and something to eat
      await expect(page.locator('.home-btn')).toBeVisible();
      await expect(page.locator('.munch-btn')).toBeVisible();
      const boxes = await page.evaluate(() => ['.home-btn', '.bag-btn', '.craft-btn', '.munch-btn', '.hotbar', '.grownups-hotspot'].map(sel => {
        const r = document.querySelector(sel)!.getBoundingClientRect();
        return { sel, l: r.left, t: r.top, r: r.right, b: r.bottom };
      }));
      const [home, ...others] = boxes;
      expect(home.l >= 0 && home.t >= 0 && home.r <= w && home.b <= h).toBe(true);
      for (const o of others) expect(home.l < o.r && home.r > o.l && home.t < o.b && home.b > o.t, `covers ${o.sel}`).toBe(false);
    });
  }
});

test.describe('the dinosaur town', () => {
  test('he walks from the arch across the bridge and into a house, where Mossy greets him', async ({ page }) => {
    test.setTimeout(240_000);
    await start(page, { [V3]: homeSave(8), [LAND]: 'sky' }, 'sky');
    await page.mouse.click(640, 380);
    await ev(page, d => d.resumeAudio());
    const town = await ev<{ square: Cell; bridge: { cells: Cell[] }; houses: { door: Cell; stand: Cell }[] }>(
      page, d => d.sky().town,
    );
    const { door, stand } = town.houses[0];
    const townLines = () => ev(page, d => d.pipSaid().filter((k: string) => k === 'townHello').length);
    expect(await townLines()).toBe(0);
    await walkTo(page, town.bridge.cells[Math.floor(town.bridge.cells.length / 2)], 0.45, 90_000);
    await expect.poll(townLines, { timeout: 15_000 }).toBe(1);
    await walkTo(page, town.square, 0.45);
    await Promise.all([
      walkTo(page, [door[0], door[1], stand[2] - Math.sign(stand[2] - door[2])], 0.45),
      expect(page.locator('.bubble:not([hidden]) .bubble-picture')).toHaveText('🌿', { timeout: 25_000 }),
    ]);
    for (const cell of [stand, [stand[0], stand[1] + 2, stand[2]]]) {
      await ev(page, (d, target) => { d.selectStack(8); d.game.applyIntent({ kind: 'place', cell: target }); }, cell);
      expect(await ev(page, (d, target) => d.game.world.get(...target), cell)).toBe(0);
    }
    expect(await ev(page, d => d.game.inventory.count(8))).toBe(5);
    await walkTo(page, stand, 0.45);
    await walkTo(page, town.square, 0.45);
    expect(await townLines()).toBe(1);
  });

  test('a generation 1 save keeps both its built and dug cells on reload', async ({ page }) => {
    test.setTimeout(180_000);
    // These generation 1 edits overlap the new bridge deck for this seed.
    const edits = [[81, 12, 77, PLANKS], [80, 12, 78, 0]];
    const oldSky = JSON.stringify({ version: 1, gen: 1, seed: 2026, edits, player: { x: 5.5, y: 2, z: 5.5 } });
    await start(page, { [V3]: homeSave(8), [SKY]: oldSky, [LAND]: 'sky' }, 'sky');
    const cells = () => ev(page, (d, e) => e.map(([x, y, z]: Cell) => d.game.world.get(x, y, z)), edits);
    expect(await cells()).toEqual([PLANKS, 0]);
    await ev(page, d => d.saveNow());
    expect(await json(page, SKY)).toMatchObject({ version: 1, gen: 2, edits: expect.arrayContaining(edits) });
    await page.reload();
    await inLand(page, 'sky');
    expect(await cells()).toEqual([PLANKS, 0]);
  });
});
