// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { Inventory } from '../../src/core/inventory';
import { ItemId } from '../../src/core/items';
import { SAVE_KEY, serialise, storeSave } from '../../src/core/save';
import { World } from '../../src/core/world';
import { Game } from '../../src/game/game';
import { MemoryStorage, visitStorage } from '../../src/net/visitStorage';
import { VISITOR_KEY, VisitorBag } from '../../src/net/visitorBag';

const game = () => new Game({ world: new World(8, 8, 8), spawn: { x: 2, y: 1, z: 2 } });

test('visit storage only seeds settings, and even the real save path writes no real key', () => {
  const settings = ['blockpals.hero.v1', 'blockpals.pad.v1', 'blockpals.sound.v1'];
  for (const key of [...settings, SAVE_KEY, VISITOR_KEY, 'blockpals.land.v1', 'blockpals.sky.v1']) {
    localStorage.setItem(key, 'original');
  }
  const write = vi.spyOn(Storage.prototype, 'setItem');
  const remove = vi.spyOn(Storage.prototype, 'removeItem');
  const storage = visitStorage(localStorage);
  expect(storage.length).toBe(settings.length);
  for (const key of settings) expect(storage.getItem(key)).toBe('original');
  expect(storage.getItem(SAVE_KEY)).toBeNull();
  expect(storeSave(storage, serialise(game(), 42))).toBe(true);
  storage.removeItem('blockpals.hero.v1');
  storage.clear();
  expect(write).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
  expect(localStorage.getItem(SAVE_KEY)).toBe('original');
  vi.restoreAllMocks();
  localStorage.clear();
});

test('merge recovers after the main write, keeps overflow, and is idempotent', () => {
  const storage = new MemoryStorage();
  const host = game();
  host.inventory.add(BlockId.Stone, 98);
  expect(storeSave(storage, serialise(host, 42))).toBe(true);
  const ledger = new VisitorBag(storage);
  const guest = new Inventory();
  guest.add(BlockId.Stone, 3);
  guest.add(ItemId.WheatSeed, 2);
  expect(ledger.record(guest)).toBe(true);
  const put = storage.setItem.bind(storage);
  const spy = vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
    if (key === SAVE_KEY) {
      put(key, value);
      throw new Error('page stops after the main write');
    }
    put(key, value);
  });
  ledger.merge();
  spy.mockRestore();
  expect(new VisitorBag(storage).merge()).toBe(true);
  const save = () => JSON.parse(storage.getItem(SAVE_KEY)!);
  expect(save().inventory[BlockId.Stone]).toBe(99);
  expect(save().items[ItemId.WheatSeed]).toBe(2);
  expect(storage.getItem(VISITOR_KEY)).not.toBeNull();
  expect(new VisitorBag(storage).merge()).toBe(true);
  host.inventory.remove(BlockId.Stone, 98);
  host.inventory.add(ItemId.WheatSeed, 2);
  expect(storeSave(storage, serialise(host, 42))).toBe(true);
  expect(new VisitorBag(storage).merge(host.inventory)).toBe(true);
  expect(save().inventory[BlockId.Stone]).toBe(2);
  expect(host.inventory.count(BlockId.Stone)).toBe(2);
  expect(storage.getItem(VISITOR_KEY)).toBeNull();
});

test('a failed main write leaves the entire debt for recovery', () => {
  const storage = new MemoryStorage();
  const host = game();
  expect(storeSave(storage, serialise(host, 42))).toBe(true);
  const guest = new Inventory();
  guest.add(ItemId.CarrotSeed, 2);
  const bag = new VisitorBag(storage);
  expect(bag.record(guest)).toBe(true);
  const put = storage.setItem.bind(storage);
  const spy = vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
    if (key === SAVE_KEY) throw new Error('storage full before the main write');
    put(key, value);
  });
  expect(bag.merge()).toBe(false);
  spy.mockRestore();
  expect(new VisitorBag(storage).merge(host.inventory)).toBe(true);
  expect(host.inventory.count(ItemId.CarrotSeed)).toBe(2);
  expect(storage.getItem(VISITOR_KEY)).toBeNull();
});
