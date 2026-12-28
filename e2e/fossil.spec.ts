import { expect, test, type Page } from '@playwright/test';
import { DINO_BLOCKS } from '../src/core/dino';
import { DINO_KINDS, makeDinoGame } from '../src/core/dinoPuzzles';
import { STAR_BLOCKS } from '../src/core/mythical';
import { mulberry32 } from '../src/core/rng';
import { frames, gotoGame } from './helpers';

const V3 = 'blockpals.save.v3';
const homeSave = JSON.stringify({
  version: 3, gen: 4, origin: [48, 48, 48], seed: 2026, edits: [], inventory: {},
  player: { x: 122.5, y: 54, z: 122.5 }, savedAt: Date.now(), flags: { ledToVillage: true, hints: [] },
  wizard: { met: true, gift: true, starBlocks: Object.fromEntries(STAR_BLOCKS.map(id => [id, 1])) },
});

const ev = <T>(page: Page, fn: (d: any, arg: any) => T, arg?: unknown): Promise<T> =>
  page.evaluate(([src, a]) => (new Function('d', 'a', `return (${src})(d, a);`))((window as any).__debug, a), [fn.toString(), arg] as const) as Promise<T>;

async function inSky(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as any).__debug?.land?.() === 'sky' && !document.getElementById('loading'), undefined, { timeout: 90_000 });
  await frames(page, 10);
}

async function tapProfessor(page: Page): Promise<void> {
  // Across the cave room, with the wall behind the player and the professor in front.
  const placed = await ev(page, d => {
    const { wizardSpot: [x, y, z], home: { facing } } = d.sky().fossil;
    const across = { north: [-1, 0], south: [1, 0], east: [0, 1], west: [0, -1] }[facing as string]!;
    const [dx, dz] = across;
    const ok = d.teleport(x + 0.5 + 2 * dx, y, z + 0.5 + 2 * dz);
    d.setCamera(Math.atan2(-dx, -dz), 0.13);
    return ok;
  });
  expect(placed).toBe(true);
  await frames(page, 30);
  const p = await ev<{ x: number; y: number }>(page, d => d.wizard().screenOf());
  expect(await ev(page, (d, at) => d.entityAt(at.x, at.y), p)).toEqual({ type: 'wizard', id: -1 });
  await page.touchscreen.tap(p.x, p.y);
  await expect(page.locator('.fossil-screen')).toBeVisible();
}

const readV3 = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key)!), V3);

test('Professor Fossil’s maths and reading prizes survive a reload', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 800, height: 480 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await gotoGame(page, undefined, { [V3]: homeSave, 'blockpals.land.v1': 'sky' });
  await inSky(page);
  expect(await ev(page, d => d.fossil()?.bones)).toEqual([0, 0, 0]);

  await tapProfessor(page);
  expect(DINO_KINDS).toContain(await ev(page, d => d.wizard().puzzle().kind));
  await expect(page.getByRole('button', { name: 'Professor Fossil' })).toBeVisible();
  await expect(page.locator('.fossil-screen .wiz-tab, .fossil-screen .wiz-door, .fossil-screen .wiz-switch')).toHaveCount(0);
  await page.waitForTimeout(500); // opening tap debounce

  for (const [i, kind] of (['story', 'tale'] as const).entries()) {
    const puzzle = makeDinoGame(kind, 0, mulberry32(i + 1));
    if (!('answer' in puzzle)) throw new Error('Expected a single answer');
    await ev(page, (d, p) => d.wizard().play(p), puzzle);
    await page.locator(`.fossil-screen [data-option="${puzzle.answer}"]`).tap();
    await expect(page.locator('.wiz-dino-prize')).toContainText('Bone for the three-horn');
    expect(await ev(page, d => d.fossil().bones)).toEqual([i + 1, 0, 0]);
    const save = await readV3(page);
    expect(save.wizard).toMatchObject({ bones: i + 1, dino: { solved: i + 1, clean: i + 1 } });
    expect(save.inventory[DINO_BLOCKS[i]]).toBe(2);
  }
  await page.reload();
  await inSky(page);
  expect(await ev(page, d => d.fossil())).toEqual({ bones: [2, 0, 0], visible: true });
  expect((await readV3(page)).inventory).toMatchObject({ [DINO_BLOCKS[0]]: 2, [DINO_BLOCKS[1]]: 2 });
  expect(await ev(page, d => d.stats().triangles)).toBeLessThanOrEqual(90_000);
  expect(errors).toEqual([]);
});

test('every kind fits on the 800×480 tablet with large answer buttons', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 800, height: 480 });
  await gotoGame(page, undefined, { [V3]: homeSave, 'blockpals.land.v1': 'sky' });
  await inSky(page);
  await tapProfessor(page);
  for (const kind of DINO_KINDS) {
    await ev(page, (d, p) => d.wizard().play(p), makeDinoGame(kind, 9, mulberry32(14)));
    const fits = () => page.locator('.fossil-screen').evaluate(root => {
      const body = root.querySelector('.wiz-body')!;
      const buttons = [...root.querySelectorAll('button')];
      return body.scrollHeight <= body.clientHeight && body.scrollWidth <= body.clientWidth && buttons.every(button => {
        const r = button.getBoundingClientRect();
        return r.width >= 72 && r.height >= 72 && r.left >= 0 && r.top >= 0 && r.right <= 800 && r.bottom <= 480;
      });
    });
    // The cards may still be popping in.
    await expect.poll(fits, { message: kind, timeout: 5000 }).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.fossil-screen')).toBeHidden();
});
