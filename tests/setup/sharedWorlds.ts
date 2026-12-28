import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import v8 from 'node:v8';
import { inject, vi } from 'vitest';
import { World } from '../../src/core/world';
import type { GeneratedWorld } from '../../src/core/worldgen';

/**
 * Most tests need the same two worlds, and building one is the slowest thing they do. The first test in a run to
 * ask builds it with the current code; every later call gets its own fresh copy, so no test can see another's changes.
 * A test about the generator itself (repeatable, or fast enough) must build for real: put
 * `vi.unmock('../../src/core/worldgen')` at the top of its file.
 */
const SHARED = new Set([1234, 2026]);
const kept = new Map<number, Buffer>();

vi.mock('../../src/core/worldgen', async importOriginal => {
  const real = await importOriginal<typeof import('../../src/core/worldgen')>();
  const generateWorld: typeof real.generateWorld = (seed = 2026, opts) => {
    if (opts !== undefined || !SHARED.has(seed)) return real.generateWorld(seed, opts);
    const file = join(inject('worldDir'), `${seed}.bin`);
    let bytes = kept.get(seed);
    if (!bytes && existsSync(file)) kept.set(seed, bytes = readFileSync(file));
    if (!bytes) {
      const made = real.generateWorld(seed);
      const { world, ...layout } = made;
      bytes = v8.serialize({ layout, size: [world.sizeX, world.sizeY, world.sizeZ], cells: world.buffer });
      kept.set(seed, bytes);
      // Renamed into place, so another worker never reads half a file.
      const part = `${file}.${process.pid}.${performance.now()}`;
      writeFileSync(part, bytes);
      renameSync(part, file);
      return made;
    }
    const { layout, size: [x, y, z], cells } = v8.deserialize(bytes) as
      { layout: Omit<GeneratedWorld, 'world'>; size: [number, number, number]; cells: Uint8Array };
    // The cells are a view into the bytes just read: copy them out.
    return { ...layout, world: World.fromBuffer(x, y, z, Uint8Array.from(cells)) };
  };
  return { ...real, generateWorld };
});
