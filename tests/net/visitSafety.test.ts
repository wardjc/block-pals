import { expect, test, vi } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { BAD_VISITOR_KEY, SAVE_KEY, serialise, storeSave, VISITOR_KEY } from '../../src/core/save';
import { World } from '../../src/core/world';
import { Game } from '../../src/game/game';
import { HostSession } from '../../src/net/hostSession';
import { memoryPair } from '../../src/net/transport';
import { VisitorBag } from '../../src/net/visitorBag';
import { VisitorSession } from '../../src/net/visitorSession';
import { VisitOffer } from '../../src/net/visitOffer';
import { MemoryStorage } from '../../src/net/visitStorage';

const base = (): World => { const w = new World(24, 8, 24); w.fillLayer(0, BlockId.Dirt); return w; };

/** A visit wired as main.ts does it: every save of the world is followed by host.saved(). */
async function visit() {
  const world = base();
  world.set(14, 1, 12, BlockId.Wood);
  const game = new Game({ world, spawn: { x: 3.5, y: 1, z: 3.5 } });
  const storage = new MemoryStorage();
  const s = { frozen: false, world, game, storage, save: (): boolean => {
    if (s.frozen || !storeSave(storage, serialise(game, 42))) return false;
    host.saved();
    return true;
  } };
  const offer = new VisitOffer();
  const [door, guest] = memoryPair({ delay: 1 });
  const host: HostSession = new HostSession({
    game, offer, build: 'b', land: 'home', seed: 42, gen: 4, spawn: [12, 1, 12], bag: new VisitorBag(storage), saveHost: s.save,
  });
  s.save();
  expect(host.accept(door)).toBe(true);
  const visitor = new VisitorSession({ transport: guest, sessionId: offer.id, build: 'b', generate: base });
  await vi.waitFor(() => expect(visitor.state).toBe('ready'));
  return Object.assign(s, { host, visitor });
}

async function digWood(s: Awaited<ReturnType<typeof visit>>): Promise<void> {
  expect(s.visitor.request('dig', [14, 1, 12])).toBe(true);
  await vi.waitFor(() => expect(s.visitor.lastResult?.accepted).toBe(true));
}

const stored = (storage: Storage) => JSON.parse(storage.getItem(SAVE_KEY)!);

test('a loaded copy is not overwritten when the visit ends after it', async () => {
  const s = await visit();
  await digWood(s);
  s.frozen = true; // the grown-ups' menu has stopped saving and stored another world
  s.storage.setItem(SAVE_KEY, 'the loaded copy');
  s.host.close();
  expect(s.storage.getItem(SAVE_KEY)).toBe('the loaded copy');
});

test('a crash before the next save neither doubles nor loses the block', async () => {
  const s = await visit();
  await digWood(s);
  const crashed = new MemoryStorage();
  for (const key of [SAVE_KEY, VISITOR_KEY]) { const v = s.storage.getItem(key); if (v !== null) crashed.setItem(key, v); }
  new VisitorBag(crashed).merge();
  expect(stored(crashed).edits).toContainEqual([14, 1, 12, BlockId.Wood]);
  expect(stored(crashed).inventory[BlockId.Wood]).toBeUndefined();

  s.save(); // the ordinary autosave: from here the block is in the bag, and only there
  new VisitorBag(s.storage).merge();
  expect(stored(s.storage).edits).not.toContainEqual([14, 1, 12, BlockId.Wood]);
  expect(stored(s.storage).inventory[BlockId.Wood]).toBe(1);
  s.host.close();
});

test('items that could not be stored when the visit ended are kept and stored with a later save', async () => {
  const s = await visit();
  await digWood(s);
  const full = vi.spyOn(s.storage, 'setItem').mockImplementation(() => { throw new Error('full'); });
  s.host.close();
  expect(s.host.owing).toBe(true);
  full.mockRestore();
  expect(s.save()).toBe(true);
  expect(s.host.owing).toBe(false);
  expect(s.game.inventory.count(BlockId.Wood)).toBe(1);
  expect(stored(s.storage).inventory[BlockId.Wood]).toBe(1);
  s.save();
  expect(s.game.inventory.count(BlockId.Wood)).toBe(1);
});

test('leaves growing over the visitor never trap them', async () => {
  const s = await visit();
  s.world.set(12, 2, 12, BlockId.Leaves);
  await vi.waitFor(() => expect(s.visitor.world!.get(12, 2, 12)).toBe(BlockId.Leaves));
  s.visitor.move([12, 3, 12], 0);
  await vi.waitFor(() => expect(s.host.visitor?.feet).toEqual([12, 3, 12]));
  s.host.close();
});

test('a visitor who is not stuck still cannot jump up or far', async () => {
  const s = await visit();
  s.world.set(12, 3, 12, BlockId.Leaves);
  for (const cell of [[12, 4, 12], [15, 1, 12]] as [number, number, number][]) s.visitor.move(cell, 0);
  await new Promise(resolve => setTimeout(resolve, 60));
  expect(s.host.visitor?.feet).toEqual([12, 1, 12]);
  s.host.close();
});

test('an unreadable bag is kept aside and does not stop visits for good', () => {
  const storage = new MemoryStorage();
  storage.setItem(VISITOR_KEY, '{broken');
  expect(new VisitorBag(storage).begin()).toBe(true);
  expect(storage.getItem(BAD_VISITOR_KEY)).toBe('{broken');
  expect(storage.getItem(VISITOR_KEY)).toBeNull();
});
