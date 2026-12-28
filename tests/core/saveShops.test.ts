// @vitest-environment jsdom
import { webcrypto } from 'node:crypto';
import { beforeEach, describe, expect, test } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { Inventory } from '../../src/core/inventory';
import { ItemId } from '../../src/core/items';
import { SAVE_KEY, applySave, parseSave, readSave, storeSave, type SaveData } from '../../src/core/save';
import { buildBundle, commitImport, parseBundle, type Sha256 } from '../../src/core/saveTransfer';
import { SKY_KEY, readSky, storeSky, type SkySave } from '../../src/core/skySave';
import { saveFixtureRaw } from '../helpers/fixtures';

const sha256: Sha256 = async text => Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
  b => b.toString(16).padStart(2, '0')).join('');

const ITEMS_HELD = { [ItemId.Coin]: 99, [ItemId.Bread]: 7, [ItemId.Cake]: 1, [ItemId.Biscuit]: 98, [ItemId.Egg]: 3 };
const ORDER = [ItemId.Egg, ItemId.Coin, ItemId.Bread, ItemId.Cake, ItemId.Biscuit];
const home = (): SaveData => ({
  version: 3, gen: 4, origin: [48, 48, 48], seed: 7, edits: [], inventory: { [BlockId.Lamp]: 4 }, items: ITEMS_HELD, itemOrder: ORDER,
  player: { x: 50.5, y: 60, z: 50.5 }, savedAt: 1_700_000_000_000, flags: { ledToVillage: true, hints: ['bakeryShop', 'blockShop'] },
});
const sky: SkySave = { version: 1, gen: 1, seed: 7, edits: [], player: { x: 5.5, y: 31, z: 5.5 }, savedAt: 9 };
const counts = (d: SaveData) => {
  const inv = Inventory.fromJSON(d.inventory, d.order, d.items, d.itemOrder);
  return { blocks: inv.toJSON(), items: inv.itemsToJSON(), order: inv.itemOrder() };
};
const expected = { blocks: { [BlockId.Lamp]: 4 }, items: ITEMS_HELD, order: ORDER };

beforeEach(() => localStorage.clear());

describe('a save holding coins and baked food', () => {
  test('the home save round-trips with every count and the shop hints', () => {
    expect(storeSave(localStorage, home())).toBe(true);
    const back = readSave(localStorage)!;
    expect(counts(back)).toEqual(expected);
    expect(back.flags.hints).toEqual(['bakeryShop', 'blockShop']);
    expect(applySave(back).inventory.itemsToJSON()).toEqual(ITEMS_HELD);
  });

  test('a sky save keeps the whole bag', () => {
    expect(storeSave(localStorage, home())).toBe(true);
    const bag = applySave(readSave(localStorage)!).inventory;
    expect(storeSky(localStorage, sky, home(), bag)).toBe(true);
    expect(readSky(localStorage)).not.toBeNull();
    expect(localStorage.getItem(SKY_KEY)).not.toBeNull();
    expect(counts(readSave(localStorage)!)).toEqual(expected);
  });

  test('save a copy and load it on another device: every count intact', async () => {
    expect(storeSave(localStorage, home())).toBe(true);
    expect(storeSky(localStorage, sky, home(), applySave(readSave(localStorage)!).inventory)).toBe(true);
    const made = await buildBundle({ storage: localStorage, now: () => 0, sha256, flush: () => true });
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const skyText = localStorage.getItem(SKY_KEY);
    localStorage.clear();
    const read = await parseBundle(made.text, { storage: localStorage, now: () => 0, sha256 });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(commitImport(read.raw, { storage: localStorage, sky: read.sky, stopAutosave: () => {} }).ok).toBe(true);
    expect(counts(parseSave(localStorage.getItem(SAVE_KEY))!)).toEqual(expected);
    expect(localStorage.getItem(SKY_KEY)).toBe(skyText);
  });
});

describe('older saves', () => {
  test.each(['v1-extremes', 'v2-extremes', 'v2-extremes-corner', 'v2-gen3-tower'] as const)('%s loads with its bag unchanged and no coins', name => {
    const raw = saveFixtureRaw(name);
    const old = JSON.parse(raw) as { inventory: Record<string, number>; items?: Record<string, number> };
    localStorage.setItem(name.startsWith('v1') ? 'blockpals.save.v1' : 'blockpals.save.v2', raw);
    const data = readSave(localStorage)!;
    expect(data.inventory).toEqual(old.inventory);
    expect(data.items ?? {}).toEqual(old.items ?? {});
    for (const id of [ItemId.Coin, ItemId.Bread, ItemId.Cake, ItemId.Biscuit]) expect(applySave(data).inventory.count(id)).toBe(0);
  });
});
