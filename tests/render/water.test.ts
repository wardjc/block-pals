import { describe, expect, test } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { Streams } from '../../src/core/flow';
import { World } from '../../src/core/world';
import { buildSectionGeometry } from '../../src/render/mesher';
import { buildWaterGeometry } from '../../src/render/water';

const uv = () => [0, 0, 1, 1] as [number, number, number, number];
const flat = () => {
  const w = new World(16, 16, 16);
  w.fillLayer(0, BlockId.Stone);
  return w;
};

describe('the picture of the water', () => {
  test('a spring is not meshed as a block, and hides nothing beside it', () => {
    const w = flat();
    const before = buildSectionGeometry(w, 0, 0, 0, uv);
    w.set(5, 1, 5, BlockId.Spring);
    const after = buildSectionGeometry(w, 0, 0, 0, uv);
    expect(after.indices.length).toBe(before.indices.length);
    expect(after.transparent.indices.length).toBe(0);
  });

  test('no water, no triangles; a level stream is shallow', () => {
    const w = flat();
    const streams = new Streams(w);
    expect(buildWaterGeometry(w, streams).indices).toHaveLength(0);
    w.set(5, 1, 5, BlockId.Spring);
    streams.flush();
    const g = buildWaterGeometry(w, streams);
    expect(g.indices.length).toBeGreaterThan(0);
    for (const i of g.indices) expect(i).toBeLessThan(g.positions.length / 3);
    const ys = g.positions.filter((_, i) => i % 3 === 1);
    expect(Math.min(...ys)).toBe(1);
    expect(Math.max(...ys)).toBeLessThan(2);
  });
});
