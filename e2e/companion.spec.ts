import { expect, test } from '@playwright/test';
import { clipKey } from '../src/audio/voiceKey';
import { COMPANION_LINES } from '../src/content/companions';
import { COMPANION_KEY } from '../src/render/companionSetting';
import { ready, type FarmDbg } from './helpers';

test('pick a companion from the backpack, reload, and it is still the one', async ({ page }) => {
  await ready(page);
  const picker = page.getByRole('dialog', { name: 'Choose a companion' });
  const state = () => page.evaluate(() => {
    const d = window.__debug as unknown as FarmDbg & { companion(): string };
    return { companion: d.companion(), paused: d.game.paused };
  });
  const openPicker = async () => {
    await page.evaluate(() => (window.__debug as unknown as FarmDbg).openBag());
    await page.getByRole('button', { name: 'Change companion' }).click();
    await expect(picker.getByRole('button')).toHaveCount(5);
  };
  expect(await state()).toEqual({ companion: 'pip', paused: false });
  await expect(picker).toBeHidden();

  await openPicker();
  expect((await state()).paused).toBe(true);
  await picker.getByRole('button', { name: 'Puppy' }).tap();
  await expect(picker).toBeHidden();
  expect(await state()).toEqual({ companion: 'puppy', paused: false });
  expect(await page.evaluate(key => localStorage.getItem(key), COMPANION_KEY)).toBe('puppy');
  // It waits for the hello to finish, which takes longer on a slow machine.
  await expect.poll(() => page.evaluate(() => (window.__debug as unknown as FarmDbg).voiceLast().key), { timeout: 30_000 })
    .toBe(clipKey('pip', COMPANION_LINES.puppy.line));

  await page.reload();
  await page.waitForFunction(() => !!window.__debug);
  await expect(page.locator('#loading')).toBeHidden();
  expect((await state()).companion).toBe('puppy');
  await openPicker();
  await expect(picker.getByRole('button', { name: 'Puppy' })).toBeFocused();
});
