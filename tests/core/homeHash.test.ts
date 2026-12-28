import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { generateWorld, GEN_VERSION } from '../../src/core/worldgen';

// About the generator itself: always built for real (see tests/setup/sharedWorlds.ts).
vi.unmock('../../src/core/worldgen');

describe('the home world stays byte-identical', () => {
  it('generateWorld(2026) hashes as it did before the sky land', () => {
    const hash = createHash('sha256').update(generateWorld(2026).world.buffer).digest('hex');
    expect(hash).toBe('db9bfedaf4b4b3b778e6c0199a98a6dec40cde20d4f226b66a65172c710dada1');
    expect(GEN_VERSION).toBe(4);
  });
});
