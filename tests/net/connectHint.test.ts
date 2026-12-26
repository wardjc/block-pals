import { afterEach, expect, test, vi } from 'vitest';
import { connectHint } from '../../src/net/connectHint';
import { withCamera } from '../../src/ui/visitCamera';

const sdp = (...ips: string[]) => ['v=0', ...ips.map((ip, i) => `a=candidate:${i + 1} 1 udp 1 ${ip} 5000 typ host`)].join('\r\n');
const hidden = '0a1b2c3d-1111-2222-3333-444455556666.local';

test('says why two devices could not meet', () => {
  expect(connectHint(sdp('192.168.1.20'), sdp('192.168.1.31'))).toBe('blocked');
  expect(connectHint(sdp('10.9.8.7', '192.168.1.20'), sdp('192.168.1.31'))).toBe('blocked');
  expect(connectHint(sdp('192.168.1.20'), sdp('100.72.3.4'))).toBe('apart');
  expect(connectHint(sdp(hidden), sdp('192.168.1.31'))).toBe('hidden');
  expect(connectHint(sdp('192.168.1.31'), sdp(hidden, 'fe80::1'))).toBe('hidden');
});

afterEach(() => vi.unstubAllGlobals());

test('the code is made while the camera is on, and the camera always goes off again', async () => {
  const stop = vi.fn();
  const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  const live = new AbortController();
  expect(await withCamera(live.signal, async () => { expect(stop).not.toHaveBeenCalled(); return 'code'; })).toBe('code');
  expect(stop).toHaveBeenCalledTimes(1);
  await expect(withCamera(live.signal, async () => { throw new Error('no'); })).rejects.toThrow('no');
  expect(stop).toHaveBeenCalledTimes(2);
  live.abort();
  const task = vi.fn();
  expect(await withCamera(live.signal, task)).toBeUndefined();
  expect(task).not.toHaveBeenCalled();
  expect(stop).toHaveBeenCalledTimes(3);
  getUserMedia.mockRejectedValue(new Error('refused'));
  expect(await withCamera(new AbortController().signal, task)).toBeUndefined();
});
