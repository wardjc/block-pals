import { expect, test, vi } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { ItemId } from '../../src/core/items';
import { SAVE_KEY, serialise, storeSave } from '../../src/core/save';
import { World } from '../../src/core/world';
import { Game } from '../../src/game/game';
import { HostSession } from '../../src/net/hostSession';
import { VisitorSession } from '../../src/net/visitorSession';
import { VisitOffer } from '../../src/net/visitOffer';
import { memoryPair } from '../../src/net/transport';
import { VisitorBag } from '../../src/net/visitorBag';
import { MemoryStorage } from '../../src/net/visitStorage';

function base() {
  const world = new World(24, 8, 24);
  world.fillLayer(0, BlockId.Dirt);
  return world;
}

function setup(drop?: (data: string) => boolean, build = 'test-build', generate = base, delay = 10) {
  let time = 1000;
  const world = base();
  const game = new Game({ world, spawn: { x: 3.5, y: 1, z: 3.5 } });
  const offer = new VisitOffer(() => time);
  const [door, guest] = memoryPair({ delay, drop });
  const storage = new MemoryStorage();
  const ledger = new VisitorBag(storage);
  const host = new HostSession({
    game, offer, build: 'test-build', land: 'home', seed: 42, gen: 4, spawn: [12, 1, 12], bag: ledger, now: () => time,
    saveHost: () => storeSave(storage, serialise(game, 42)),
  });
  expect(host.accept(door)).toBe(true);
  const visitor = new VisitorSession({ transport: guest, sessionId: offer.id, build, generate });
  return { host, visitor, world, game, offer, storage, time: (value: number) => { time = value; } };
}

test('edits made while a snapshot is in flight are delivered before play starts', async () => {
  let editedDuringSend = false;
  const s = setup(wire => {
    if (!editedDuringSend && JSON.parse(wire).type === 'snapshot-edits') {
      editedDuringSend = true;
      s.world.set(14, 1, 12, BlockId.Wood);
      s.world.set(13, 1, 13, BlockId.Planks);
    }
    return false;
  });
  try {
    s.world.set(14, 1, 12, BlockId.Stone);
    for (let i = 0; i < 2300; i++) s.world.set(i % 24, 3 + Math.floor(i / (24 * 24)), Math.floor(i / 24) % 24, BlockId.Glass);
    await vi.waitFor(() => expect(s.visitor.state).toBe('ready'));
    expect(editedDuringSend).toBe(true);
    expect(s.visitor.world?.buffer).toEqual(s.world.buffer);
    expect(s.host.accept(memoryPair()[0])).toBe(false);
  } finally { s.host.close(); }
});

test('visitor digs, plants, helps and builds independently, and refusals roll back', async () => {
  const s = setup();
  try {
    const { visitor, game, world } = s;
    world.set(14, 1, 12, BlockId.Wood);
    world.set(13, 1, 13, BlockId.Wheat3);
    world.set(13, 1, 14, BlockId.Chest);
    world.set(16, 1, 12, BlockId.Stone);
    game.inventory.add(BlockId.Bricks, 2);
    game.selected = BlockId.Bricks;
    const events: string[] = [];
    game.on(event => events.push(event.type));
    const whose: string[] = []; // his picture jobs count only his own planting and picking
    game.farm.onEvent(event => whose.push(`${event.type} ${game.visitorActing ? 'visitor' : 'his'}`));
    game.update(19);
    await vi.waitFor(() => expect(visitor.state).toBe('ready'));
    expect(visitor.request('dig', [14, 1, 12])).toBe(true);
    expect(visitor.displayBlock([14, 1, 12])).toBe(BlockId.Air);
    await vi.waitFor(() => expect(visitor.lastResult?.accepted).toBe(true));
    expect(visitor.bag.count(BlockId.Wood)).toBe(1);
    s.time(1400);
    expect(visitor.request('place', [14, 1, 13], BlockId.Wood)).toBe(true);
    await vi.waitFor(() => expect(world.get(14, 1, 13)).toBe(BlockId.Wood));
    await vi.waitFor(() => expect(visitor.bag.count(BlockId.Wood)).toBe(0));
    s.time(1800);
    expect(visitor.request('dig', [13, 1, 13])).toBe(true);
    await vi.waitFor(() => expect(visitor.bag.count(ItemId.WheatSeed)).toBeGreaterThan(0));
    s.time(2200);
    expect(visitor.request('plant', [13, 1, 13], ItemId.WheatSeed)).toBe(true);
    await vi.waitFor(() => expect(visitor.world?.get(13, 1, 13)).toBe(BlockId.Wheat0));
    await vi.waitFor(() => expect(visitor.lastResult?.id).toBe(4));
    s.time(2600);
    expect(visitor.request('help', [13, 1, 13])).toBe(true);
    await vi.waitFor(() => expect(visitor.lastResult?.id).toBe(5));
    expect(visitor.world?.get(13, 1, 13)).toBe(BlockId.Wheat1);
    s.time(3000);
    expect(visitor.move([17, 1, 12], 0)).toBe(true);
    await vi.waitFor(() => expect(visitor.moveAcknowledged).toBe(1));
    expect(visitor.feet).toEqual([12, 1, 12]);
    expect(visitor.request('dig', [16, 1, 12])).toBe(true);
    expect(visitor.displayBlock([16, 1, 12])).toBe(BlockId.Air);
    await vi.waitFor(() => expect(visitor.lastResult).toEqual({ id: 6, accepted: false }));
    expect(visitor.displayBlock([16, 1, 12])).toBe(BlockId.Stone);
    s.time(3400);
    expect(visitor.request('open', [13, 1, 14])).toBe(true);
    await vi.waitFor(() => expect(visitor.lastResult).toEqual({ id: 7, accepted: false }));
    expect(world.get(13, 1, 14)).toBe(BlockId.Chest);
    expect(game.player.feetCell()).toEqual([3, 1, 3]);
    expect(game.inventory.count(BlockId.Bricks)).toBe(2);
    expect(game.selected).toBe(BlockId.Bricks);
    game.update(1);
    expect(events).toEqual(['idle']);
    expect(whose).toContain('planted visitor');
    expect(whose.filter(w => w.endsWith('his'))).toEqual([]);
    expect(game.visitorActing).toBe(false);
  } finally { s.host.close(); }
});

test('a visitor can never dig up his prize blocks, whichever wizard gave them', async () => {
  const s = setup();
  try {
    const cells: [number, number, number][] = [[13, 1, 12], [13, 1, 13]];
    s.world.set(...cells[0], BlockId.HoneyStar);
    s.world.set(...cells[1], BlockId.Amber);
    await vi.waitFor(() => expect(s.visitor.state).toBe('ready'));
    for (const [i, cell] of cells.entries()) {
      s.time(1000 + 400 * i);
      s.visitor.request('dig', cell);
      await vi.waitFor(() => expect(s.visitor.lastResult).toEqual({ id: i + 1, accepted: false }));
    }
    expect(cells.map(c => s.world.get(...c))).toEqual([BlockId.HoneyStar, BlockId.Amber]);
    expect(s.visitor.bag.slots()).toEqual([]);
  } finally { s.host.close(); }
});

test('a lost snapshot chunk, checksum mismatch and build mismatch fail closed', async () => {
  for (const [drop, build, generator, reason] of [
    [(data: string) => JSON.parse(data).type === 'snapshot-edits', 'test-build', base, 'snapshot'],
    [undefined, 'test-build', () => { const w = base(); w.set(0, 0, 0, BlockId.Glass); return w; }, 'snapshot'],
    [undefined, 'old-build', base, 'build'],
  ] as const) {
    const s = setup(drop, build, generator);
    try {
      s.world.set(13, 1, 12, BlockId.Wood);
      await vi.waitFor(() => expect(s.visitor.failure).toBe(reason));
      expect(s.visitor.world).toBeNull();
    } finally { s.host.close(); }
  }
});

test('offer lifetime is five minutes and claims cannot be reused', () => {
  let time = 0;
  const offer = new VisitOffer(() => time);
  expect(offer.claim()).toBe(true);
  expect(offer.claim()).toBe(false);
  const expiring = new VisitOffer(() => time);
  time = 300_000;
  expect(expiring.claim()).toBe(false);
});

test('a dropped catch-up patch prevents ready even after a correct snapshot', async () => {
  const s = setup(wire => {
    const type = JSON.parse(wire).type;
    if (type === 'snapshot-end') s.world.set(14, 1, 12, BlockId.Glass);
    return type === 'patch';
  });
  try {
    await vi.waitFor(() => expect(s.visitor.failure).toBe('snapshot'));
    expect(s.visitor.world).toBeNull();
  } finally { s.host.close(); }
});

test('visitor movement uses the shared step rules, and dig bursts are capped', async () => {
  const s = setup();
  try {
    const { visitor, world, game } = s;
    world.set(12, 1, 13, BlockId.Stone);
    world.set(12, 2, 13, BlockId.Stone);
    world.set(14, 1, 11, BlockId.Wood);
    world.set(14, 1, 12, BlockId.Wood);
    world.set(14, 1, 13, BlockId.Wood);
    world.set(14, 1, 14, BlockId.Wood);
    await vi.waitFor(() => expect(visitor.state).toBe('ready'));
    expect(visitor.move([12, 1, 13], 0)).toBe(true);
    await vi.waitFor(() => expect(visitor.moveAcknowledged).toBe(1));
    expect(visitor.feet).toEqual([12, 1, 12]);
    expect(visitor.move([13, 1, 12], 1)).toBe(true);
    await vi.waitFor(() => expect(visitor.moveAcknowledged).toBe(2));
    expect(s.host.visitor).toEqual({ feet: [13, 1, 12], heading: 1 });
    for (let i = 0; i < 4; i++) {
      expect(visitor.request('dig', [14, 1, 11 + i])).toBe(true);
      await vi.waitFor(() => expect(visitor.lastResult).toEqual({ id: i + 1, accepted: i < 3 }));
    }
    expect(world.get(14, 1, 14)).toBe(BlockId.Wood);
    expect(visitor.bag.count(BlockId.Wood)).toBe(3);
    expect(game.inventory.count(BlockId.Wood)).toBe(0);
    visitor.close();
    expect(game.inventory.count(BlockId.Wood)).toBe(3);
    expect(JSON.parse(s.storage.getItem(SAVE_KEY)!).inventory[BlockId.Wood]).toBe(3);
    s.host.close();
    expect(game.inventory.count(BlockId.Wood)).toBe(3);
  } finally { s.host.close(); }
});

test.each(['home', 'sky'] as const)('the default visitor regenerates the real %s world', async land => {
  const { generateSky } = await import('../../src/core/sky');
  const { GEN_VERSION, generateWorld } = await import('../../src/core/worldgen');
  const { SKY_GEN } = await import('../../src/core/bounds');
  const { settleCell } = await import('../../src/core/pathfind');
  const seed = 2026;
  const generated = land === 'home' ? generateWorld(seed) : generateSky(seed);
  const game = new Game(generated);
  const [door, guest] = memoryPair();
  const offer = new VisitOffer();
  const host = new HostSession({
    game, offer, build: 'test-build', land, seed, gen: land === 'home' ? GEN_VERSION : SKY_GEN,
    bag: new VisitorBag(new MemoryStorage()), spawn: settleCell(game.world, game.player.feetCell()),
  });
  try {
    game.world.set(15, 5, 15, BlockId.Bricks);
    expect(host.accept(door)).toBe(true);
    const visitor = new VisitorSession({ transport: guest, sessionId: offer.id, build: 'test-build' });
    await vi.waitFor(() => expect(visitor.state).toBe('ready'), { timeout: 10_000 });
    expect(visitor.world?.get(15, 5, 15)).toBe(BlockId.Bricks);
    expect(visitor.world?.buffer.length).toBe(game.world.buffer.length);
  } finally { host.close(); }
});

test('each side gets the chosen character and an orderly leave closes the host', async () => {
  const { host, visitor } = setup();
  try {
    await vi.waitFor(() => expect(visitor.state).toBe('ready'));
    visitor.showHero('F');
    const pose = { x: 3.6, y: 1, z: 3.75, heading: -0.25, hero: 'C' } as const;
    host.showHost(pose);
    await vi.waitFor(() => {
      expect(host.hero).toBe('F');
      expect(visitor.host).toEqual(pose);
    });
    await visitor.leave();
    expect(host.state).toBe('closed');
  } finally { host.close(); }
});

test('creature frames send at most eight times a second and skip all work under backpressure', async () => {
  const { CREATURE_LIMIT, CREATURE_FRAME_BYTES, CreatureType } = await import('../../src/net/creatures');
  const { decode, encode } = await import('../../src/net/protocol');
  const rows = Array.from({ length: CREATURE_LIMIT }, (_, i): import('../../src/net/creatures').Creature =>
    [CreatureType.Friend, 0xffffffff - i, 1, 4, 0, 6_143, 2_176, 6_143, 127]);
  const limits = { x: 191.99999999999997, y: 68.99999999999999, z: 191.99999999999997, heading: -1.0000000000000002, hero: 'A' as const };
  const wire = encode({ type: 'creatures', rows, pose: limits, stars: 511, arch: [191, 68, 191], tree: [191, 68, 191] });
  expect(wire.length).toBeLessThanOrEqual(CREATURE_FRAME_BYTES);
  expect(decode(wire)).toMatchObject({ rows, stars: 511, arch: [191, 68, 191], tree: [191, 68, 191] });
  const invalid = (rows: unknown[]) => decode(JSON.stringify({ v: 1, type: 'creatures', rows, pose: limits, stars: 0, arch: null, tree: null }));
  expect(invalid([...rows, rows[0]])).toBeNull();
  expect(invalid([rows[0], rows[0]])).toBeNull();
  expect(invalid([[CreatureType.Dino, 0, 2, 3, 0, 40, 40, 40, 0]])).toBeNull();
  expect(invalid([[CreatureType.Pip, 0, 0, 0, 0, -1, 40, 40, 0]])).toBeNull();

  const world = base();
  const game = new Game({ world, spawn: { x: 3.5, y: 1, z: 3.5 } });
  const offer = new VisitOffer();
  let blocked = false;
  const samples = vi.fn(() => [[CreatureType.Pip, 0, 0, 0, 0, 400, 32, 400, 0] as typeof rows[number]]);
  const [door, guest] = memoryPair();
  const host = new HostSession({
    game, offer, build: 'test', land: 'home', seed: 42, gen: 4, spawn: [12, 1, 12],
    bag: new VisitorBag(new MemoryStorage()), creatures: samples,
  });
  const pose = vi.fn(() => ({ x: 3.5, y: 1, z: 3.5, heading: 0, hero: 'A' as const }));
  host.frame(0, pose);
  expect(samples).not.toHaveBeenCalled();
  expect(host.accept({ ...door, get canSendFrame() { return !blocked; } })).toBe(true);
  const visitor = new VisitorSession({ transport: guest, sessionId: offer.id, build: 'test', generate: base });
  try {
    await vi.waitFor(() => expect(visitor.state).toBe('ready'));
    for (let now = 0; now < 1000; now += 5) host.frame(now, pose);
    expect(samples).toHaveBeenCalledTimes(8);
    expect(pose).toHaveBeenCalledTimes(8);
    await vi.waitFor(() => expect(visitor.creatures).toEqual(samples.mock.results[0].value));
    blocked = true;
    for (let now = 1000; now < 2000; now += 5) host.frame(now, pose);
    expect(samples).toHaveBeenCalledTimes(8);
    expect(pose).toHaveBeenCalledTimes(8);
  } finally { host.close(); }
});

test('a visit can recover on the same link and then times out and merges once after a new drop', async () => {
  vi.useFakeTimers();
  const world = base();
  const game = new Game({ world, spawn: { x: 3.5, y: 1, z: 3.5 } });
  world.set(12, 1, 14, BlockId.Wood);
  const offer = new VisitOffer();
  const storage = new MemoryStorage();
  const [door, guest] = memoryPair();
  const links = new Set<(online: boolean) => void>();
  const onLink = (listener: (online: boolean) => void) => {
    links.add(listener);
    listener(true);
    return () => { links.delete(listener); };
  };
  const link = (online: boolean) => { for (const listener of links) listener(online); };
  let hidden = false;
  const host = new HostSession({
    game, offer, build: 'test', land: 'home', seed: 42, gen: 4, spawn: [12, 1, 12],
    bag: new VisitorBag(storage), saveHost: () => storeSave(storage, serialise(game, 42)), hidden: () => hidden,
  });
  host.accept({ ...door, onLink });
  const visitor = new VisitorSession({ transport: { ...guest, onLink }, sessionId: offer.id, build: 'test', generate: base });
  try {
    await vi.advanceTimersByTimeAsync(100);
    expect(visitor.state).toBe('ready');
    hidden = true;
    host.visibility();
    await vi.advanceTimersByTimeAsync(10);
    expect(visitor.resting).toBe('hidden');
    expect(visitor.move([12, 1, 13], 0)).toBe(false);
    hidden = false;
    host.visibility();
    await vi.advanceTimersByTimeAsync(10);
    visitor.visibility(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(visitor.move([12, 1, 13], 0)).toBe(false);
    visitor.visibility(false);
    expect(visitor.request('dig', [12, 1, 14])).toBe(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(visitor.bag.count(BlockId.Wood)).toBe(1);

    link(false);
    world.set(16, 1, 16, BlockId.Bricks);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(visitor.resting).toBe('connection');
    expect(visitor.world?.get(16, 1, 16)).toBe(BlockId.Air);
    expect(game.inventory.count(BlockId.Wood)).toBe(0);
    link(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(visitor.resting).toBeNull();
    expect(visitor.world?.get(16, 1, 16)).toBe(BlockId.Bricks);

    link(false);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(visitor.failure).toBe('connection');
    expect(host.state).toBe('closed');
    host.close();
    new VisitorBag(storage).merge();
    expect(game.inventory.count(BlockId.Wood)).toBe(1);
    expect(JSON.parse(storage.getItem(SAVE_KEY)!).inventory[BlockId.Wood]).toBe(1);
  } finally { host.close(); visitor.close(); vi.useRealTimers(); }
});

test('a trip through the arch reaches the visitor and closes the host after acknowledgement', async () => {
  let acknowledged = false;
  const { host, visitor } = setup(wire => {
    if (JSON.parse(wire).type === 'travel-ok') acknowledged = true;
    return false;
  });
  try {
    await vi.waitFor(() => expect(visitor.state).toBe('ready'));
    await host.travel();
    expect(acknowledged).toBe(true);
    expect(visitor.failure).toBe('travel');
    expect(host.state).toBe('closed');
  } finally { host.close(); visitor.close(); }
});
