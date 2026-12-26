import { expect, test } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { chunkEdits, decode, encode, MAX_MESSAGE_BYTES, VERSION, type Edit } from '../../src/net/protocol';

test('large edit lists stay under the wire limit and keep their order', () => {
  const edits: Edit[] = Array.from({ length: 19_001 }, (_, i) => [100 + i % 92, 67, 100 + (i % 8000) % 92, BlockId.Glass]);
  const chunks = [...chunkEdits(edits)];
  expect(chunks.length).toBeGreaterThan(1);
  expect(chunks.flatMap((part, index) => {
    const message = { type: 'snapshot-edits', index, edits: part } as const;
    const wire = encode(message);
    expect(new TextEncoder().encode(wire).length).toBeLessThanOrEqual(MAX_MESSAGE_BYTES);
    expect(decode(wire)).toEqual({ v: VERSION, ...message });
    return part;
  })).toEqual(edits);
});

test('rejects malformed or oversized messages and bounds cells to the requested land', () => {
  const valid = { v: VERSION, type: 'intent', id: 1, action: 'dig', cell: [127, 1, 5] };
  expect(decode(JSON.stringify(valid), { x: 128, y: 68, z: 128 })).toEqual(valid);
  for (const patch of [
    { cell: [128, 1, 5] }, { cell: [1, 1.5, 5] }, { cell: [1, 1, -1] }, { cell: [1, 1, 5, 0] },
    { action: 'craft' }, { action: 'place', held: 999 }, { extra: 'text' }, { id: 0 }, { v: VERSION + 1 },
  ]) expect(decode(JSON.stringify({ ...valid, ...patch }), { x: 128, y: 68, z: 128 })).toBeNull();
  expect(decode('{"v":1,"type":"move","id":1,"feet":[2,1,3],"heading":1e400}')).toBeNull();
  expect(decode('{"v":1,"type":"patch","index":0,"edits":[[2,1,3,255]]}')).toBeNull();
  expect(decode(' '.repeat(MAX_MESSAGE_BYTES) + '{}')).toBeNull();
  expect(decode('{')).toBeNull();
});

test('a player can stand on the roof, while an edit still has to be inside the world', () => {
  const feet = [8, 68, 8];
  expect(decode(JSON.stringify({ v: VERSION, type: 'move', id: 1, feet, heading: 0 }))).not.toBeNull();
  expect(decode(JSON.stringify({ v: VERSION, type: 'intent', id: 1, cell: feet, action: 'dig' }))).toBeNull();
  expect(decode(JSON.stringify({ v: VERSION, type: 'move', id: 1, feet: [8, 69, 8], heading: 0 }))).toBeNull();
});
