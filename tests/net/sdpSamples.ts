export const fingerprint = '25:CC:2E:E2:2B:8F:8E:A6:39:45:EF:50:07:67:4C:6C:3A:48:02:15:19:57:8F:A0:56:ED:68:A9:9D:C6:89:D1';
export const chrome = [
  'a=candidate:2058161523 1 udp 2113937151 97b6a2d1-f0b5-4a88-9fbf-ff62c2fc743b.local 57518 typ host generation 0 network-id 1',
  'a=candidate:88742039 1 udp 2113939711 2001:db8:0:1::7 57519 typ host generation 0 network-id 2',
  'a=candidate:3749258627 1 tcp 1518280447 97b6a2d1-f0b5-4a88-9fbf-ff62c2fc743b.local 9 typ host tcptype active generation 0 network-id 1',
];
export const android = [
  'a=candidate:3055095223 1 udp 2122260223 192.168.0.42 54002 typ host generation 0 network-id 3 network-cost 10',
  'a=candidate:392149212 1 udp 2122194687 291f6a2e-3e53-4eab-aa8f-b19d9cabcd09.local 53291 typ host generation 0 network-id 2 network-cost 900',
  'a=candidate:293013477 1 udp 2122131711 fd40:7d7e:8ac8::6c2:72ff:fe88:291 53292 typ host generation 0 network-id 4 network-cost 10',
];
export const safari = [
  'a=candidate:1 1 UDP 2122252543 192.168.1.121 49341 typ host',
  'a=candidate:2 1 UDP 2122187007 fe80::100:acff:fe06:887e 63123 typ host',
  'a=candidate:3 1 UDP 2122121471 apple-air.local 52219 typ host',
  'a=candidate:4 1 TCP 1518149375 192.168.1.121 9 typ host tcptype active',
];

export function sample(candidates = chrome, type: 'offer' | 'answer' = 'offer', mid = '0') {
  return { type, sdp: [
    'v=0', 'o=- 713233891434532519 2 IN IP4 127.0.0.1', 's=-', 't=0 0',
    'a=group:BUNDLE ' + mid, 'a=msid-semantic: WMS', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0', ...candidates, 'a=ice-ufrag:3AC4', 'a=ice-pwd:Dt/abl+hj8BAcSfPvr6ZjrVx',
    'a=ice-options:trickle', 'a=fingerprint:sha-256 ' + fingerprint,
    'a=setup:' + (type === 'offer' ? 'actpass' : 'active'), 'a=mid:' + mid, 'a=sctp-port:5000',
    'a=max-message-size:262144', 'a=end-of-candidates', '',
  ].join('\r\n') };
}

