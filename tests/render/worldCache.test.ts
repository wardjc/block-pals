import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { applySave } from '../../src/core/save';
import { World } from '../../src/core/world';
import { generateWorld, type GeneratedWorld } from '../../src/core/worldgen';
import { cachedWorld, type WorldStore } from '../../src/render/worldCache';

/** Like IndexedDB: what goes in and comes out is a copy. */
class FakeStore implements WorldStore {
  kept: unknown;
  read(): Promise<unknown> { return Promise.resolve(structuredClone(this.kept)); }
  write(entry: unknown): Promise<void> { this.kept = structuredClone(entry); return Promise.resolve(); }
}

let fresh: GeneratedWorld;
beforeAll(() => { fresh = generateWorld(2026); }, 180_000);
const copy = (): GeneratedWorld => {
  const { world, ...layout } = fresh;
  return { world: World.fromBuffer(world.sizeX, world.sizeY, world.sizeZ, world.buffer.slice()), ...structuredClone(layout) };
};
const now = (task: () => void): void => task();
const fill = async (store: FakeStore, build = 'b1'): Promise<GeneratedWorld> => {
  const made = await cachedWorld(2026, () => Promise.resolve(copy()), { build, store, later: now });
  await vi.waitFor(() => expect((store.kept as { stamp: string }).stamp).toBe(`${build}|2026`));
  return made;
};
const never = (): Promise<GeneratedWorld> => Promise.reject(new Error('generated again'));

describe('the kept copy of the world', () => {
  it('gives back exactly the generated world, clean and with no edits', async () => {
    const store = new FakeStore();
    await fill(store);
    const { world, ...layout } = await cachedWorld(2026, never, { build: 'b1', store });
    const { world: w, ...l } = fresh;
    expect(Buffer.compare(Buffer.from(world.buffer), Buffer.from(w.buffer))).toBe(0);
    expect(layout).toEqual(l);
    expect(world.edits()).toEqual([]);
  });

  it('never holds what he built, even when he builds before it is written', async () => {
    const store = new FakeStore();
    let write = (): void => {};
    const made = await cachedWorld(2026, () => Promise.resolve(copy()), { build: 'b1', store, later: t => { write = t; } });
    made.world.set(96, 66, 96, BlockId.Bricks);
    write();
    await vi.waitFor(() => expect(store.kept).toBeDefined());
    const again = await cachedWorld(2026, never, { build: 'b1', store });
    expect(again.world.get(96, 66, 96)).toBe(fresh.world.get(96, 66, 96));
  });

  it('replays his edits the same on a kept world as on a new one', async () => {
    const store = new FakeStore();
    await fill(store);
    const save = { version: 3, gen: 4, seed: 2026, edits: [[96, 66, 96, BlockId.Bricks], [90, 40, 90, BlockId.Air]], player: { x: 96.5, y: 60, z: 96.5 }, inventory: {}, flags: {} };
    const run = (g: GeneratedWorld) => applySave(structuredClone(save) as never, 0, g).world;
    const a = run(await cachedWorld(2026, never, { build: 'b1', store })), b = run(copy());
    expect(Buffer.compare(Buffer.from(a.buffer), Buffer.from(b.buffer))).toBe(0);
    expect(a.edits()).toEqual(b.edits());
  });

  it.each([
    ['another build', (s: FakeStore) => { (s.kept as { stamp: string }).stamp = 'old|2026'; }],
    ['another seed', (s: FakeStore) => { (s.kept as { stamp: string }).stamp = 'b1|7'; }],
    ['damaged cells', (s: FakeStore) => { const gz = (s.kept as { gz: Uint8Array }).gz; gz[gz.length >> 1] ^= 0xff; }],
    ['cut short', (s: FakeStore) => { const e = s.kept as { gz: Uint8Array }; e.gz = e.gz.slice(0, 500); }],
    ['no layout', (s: FakeStore) => { delete (s.kept as { layout?: unknown }).layout; }],
    ['rubbish', (s: FakeStore) => { s.kept = 'hello'; }],
  ])('generates instead: %s', async (_name, spoil) => {
    const store = new FakeStore();
    await fill(store);
    spoil(store);
    const generate = vi.fn(() => Promise.resolve(copy()));
    await cachedWorld(2026, generate, { build: 'b1', store, later: () => {} });
    expect(generate).toHaveBeenCalledOnce();
  });

  it('generates when storage fails or never answers', async () => {
    const generate = vi.fn(() => Promise.resolve(copy()));
    const write = (): Promise<void> => Promise.reject(new Error('full'));
    await cachedWorld(2026, generate, { build: 'b1', store: { read: () => Promise.reject(new Error('no')), write }, later: now });
    await cachedWorld(2026, generate, { build: 'b1', store: { read: () => new Promise(() => {}), write }, later: now, limitMs: 20 });
    expect(generate).toHaveBeenCalledTimes(2);
  });
});
