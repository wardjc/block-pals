import { expect, test, vi } from 'vitest';
import { memoryPair } from '../../src/net/transport';

test('memory transport delivers in order, can drop a packet and disconnects both ends', async () => {
  vi.useFakeTimers();
  try {
    const [a, b] = memoryPair({ delay: 15, drop: data => data === 'drop' });
    const seen: string[] = [];
    const closed = vi.fn();
    b.onMessage(data => seen.push(data));
    b.onClose(closed);
    const sends = ['first', 'drop', 'last'].map(data => a.send(data));
    expect(seen).toEqual([]);
    await vi.advanceTimersByTimeAsync(16);
    await Promise.all(sends);
    expect(seen).toEqual(['first', 'last']);
    const pending = a.send('late');
    const rejected = expect(pending).rejects.toThrow();
    a.close();
    await rejected;
    await vi.advanceTimersByTimeAsync(20);
    expect(seen).toEqual(['first', 'last']);
    expect(closed).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
