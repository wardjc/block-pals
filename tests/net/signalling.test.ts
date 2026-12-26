import { expect, test } from 'vitest';
import { decodeSignal, encodeSignal, newSessionId } from '../../src/net/signalling';
import { drawQr, readQr } from '../../src/net/qr';

import { android, fingerprint, safari, sample } from './sdpSamples';

test.each([
  ['desktop Chrome', sample(), ['.local 57518', '2001:db8:0:1:0:0:0:7 57519', 'tcptype active']],
  ['Android Chrome', sample(android), ['192.168.0.42 54002', '.local 53291', 'fd40:7d7e:8ac8:0:6c2:72ff:fe88:291 53292']],
  ['Safari', sample(safari, 'answer', 'data'), ['192.168.1.121 49341', 'fe80:0:0:0:100:acff:fe06:887e 63123', 'apple-air.local 52219', 'a=mid:data']],
] as const)('%s data-channel SDP survives compact signalling and QR', async (_, original, expected) => {
  const sessionId = newSessionId();
  const code = encodeSignal(original, sessionId);
  const parsed = decodeSignal(code);
  expect(parsed).toMatchObject({ sessionId, description: { type: original.type } });
  expect(parsed?.description.sdp).toContain(fingerprint);
  for (const content of expected) expect(parsed?.description.sdp).toContain(content);
  expect(encodeSignal(parsed!.description, sessionId)).toBe(code);
  const image = await drawQr(code);
  expect(image.version).toBeLessThanOrEqual(12);
  expect(await readQr(image)).toBe(code);
});

test('rejects malformed codes and SDP with missing ICE, incompatible media or invalid candidates', () => {
  const id = newSessionId();
  expect(newSessionId()).not.toBe(id);
  const original = sample();
  const code = encodeSignal(original, id);
  for (const bad of [code.slice(0, -5), code + 'A00', '!' + code.slice(1), 'Z' + code.slice(1), '']) {
    expect(decodeSignal(bad)).toBeNull();
  }
  for (const bad of [
    original.sdp.replace('sha-256', 'sha-1'),
    original.sdp.replace('a=sctp-port:5000', 'a=sctp-port:-1'),
    original.sdp.replace('a=setup:actpass', 'a=setup:active'),
    original.sdp.replace('2001:db8:0:1::7', '2001:::7'),
    original.sdp.replace('2001:db8:0:1::7', 'internet.example'),
    original.sdp.replace('a=ice-ufrag:3AC4', ''),
    original.sdp + 'm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n',
  ]) expect(() => encodeSignal({ type: 'offer', sdp: bad }, id)).toThrow();
});
