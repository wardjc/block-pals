import { packAddress, unpackAddress, type IceAddress } from './iceAddress';
import { MAX_MESSAGE_BYTES } from './protocol';

export const MAX_CANDIDATES = 16;
export const TRANSPORTS = ['udp', 'active', 'passive', 'so'] as const;
export type Candidate = { foundation: number; transport: number; priority: number; port: number; address: IceAddress };
export type SignalSdp = {
  role: number; ufrag: string; pwd: string; mid: string; fingerprint: number[];
  sctpPort: number; maxMessage: number; candidates: Candidate[];
};

const ROLES = ['actpass', 'active', 'passive'];
const SDP_LIMIT = 16_384;
export function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid visit signalling data');
}

function decimal(value: string, min: number, max: number): number {
  const n = Number(value);
  check(/^\d{1,10}$/.test(value) && n >= min && n <= max);
  return n;
}

export function validateSdp(data: SignalSdp): void {
  check(Number.isInteger(data.role) && data.role >= 0 && data.role < ROLES.length);
  check(/^[a-zA-Z0-9+/]{4,64}$/.test(data.ufrag) && /^[a-zA-Z0-9+/]{22,64}$/.test(data.pwd));
  check(/^[a-zA-Z0-9_.-]{1,32}$/.test(data.mid) && data.fingerprint.length === 32);
  check(data.sctpPort > 0 && (data.maxMessage === 0 || data.maxMessage >= MAX_MESSAGE_BYTES));
  check(data.candidates.length > 0 && data.candidates.length <= MAX_CANDIDATES);
  const seen = new Set<string>();
  const foundations = new Set<number>();
  for (const candidate of data.candidates) {
    check(candidate.transport < TRANSPORTS.length && candidate.port > 0 && candidate.priority > 0);
    if (!foundations.has(candidate.foundation)) check(candidate.foundation === foundations.size + 1);
    foundations.add(candidate.foundation);
    const text = unpackAddress(candidate.address);
    const packed = packAddress(text);
    check(packed && packed.kind === candidate.address.kind && packed.bytes.join() === candidate.address.bytes.join());
    const key = [candidate.transport, text, candidate.port].join('/');
    check(!seen.has(key));
    seen.add(key);
  }
}

export function readSdp(description: RTCSessionDescriptionInit): SignalSdp {
  const sdp = description.sdp;
  check((description.type === 'offer' || description.type === 'answer') && sdp && sdp.length <= SDP_LIMIT);
  const lines = sdp.split(/\r?\n/).filter(Boolean);
  check(lines.every(line => /^[a-z]=[\x20-\x7e]+$/.test(line)));
  const media = lines.filter(line => line.startsWith('m='));
  const match = /^m=application (\d{1,5}) UDP\/DTLS\/SCTP webrtc-datachannel$/.exec(media[0]);
  check(media.length === 1 && match);
  decimal(match[1], 1, 65535);
  const mediaStart = lines.indexOf(media[0]);
  const field = (name: string, optional = false): string => {
    const attrs = lines.filter(line => line.startsWith('a=' + name + ':'));
    check(attrs.length === 1 || (optional && attrs.length === 0));
    return attrs[0]?.slice(name.length + 3) ?? '';
  };
  const fingerprint = /^sha-256 ((?:[\da-f]{2}:){31}[\da-f]{2})$/i.exec(field('fingerprint'));
  check(fingerprint);
  const role = ROLES.indexOf(field('setup'));
  check(description.type === 'offer' ? role === 0 : role === 1 || role === 2);
  const candidateLines = lines.filter(line => line.startsWith('a=candidate:'));
  check(candidateLines.length <= MAX_CANDIDATES && candidateLines.every(line => lines.indexOf(line) > mediaStart));
  const foundations = new Map<string, number>();
  const candidates = candidateLines.map(line => {
    const [original, component, protocol, priority, ip, port, typ, kind, ...extensions] =
      line.slice('a=candidate:'.length).split(/ +/);
    check(/^[a-zA-Z0-9+/]{1,32}$/.test(original) && component === '1' && typ === 'typ' && kind === 'host');
    check(extensions.length % 2 === 0);
    let transport = 0;
    let hasTcpType = false;
    for (let i = 0; i < extensions.length; i += 2) {
      const [name, value] = [extensions[i], extensions[i + 1]];
      check(/^[a-zA-Z0-9-]+$/.test(name) && value.length > 0);
      if (name !== 'tcptype') continue;
      check(!hasTcpType);
      hasTcpType = true;
      transport = TRANSPORTS.findIndex(type => type === value);
      check(transport > 0);
    }
    const proto = protocol.toLowerCase();
    check(proto === (hasTcpType ? 'tcp' : 'udp'));
    const address = packAddress(ip);
    check(address);
    if (!foundations.has(original)) foundations.set(original, foundations.size + 1);
    return { foundation: foundations.get(original)!, transport, address,
      priority: decimal(priority, 1, 0x7fffffff), port: decimal(port, 1, 65535) };
  });
  const maxMessage = field('max-message-size', true);
  const data = {
    role, candidates, fingerprint: fingerprint[1].split(':').map(byte => Number.parseInt(byte, 16)),
    ufrag: field('ice-ufrag'), pwd: field('ice-pwd'), mid: field('mid'),
    sctpPort: decimal(field('sctp-port'), 1, 65535),
    maxMessage: maxMessage === '' ? 65536 : decimal(maxMessage, 0, 0xffffffff),
  };
  validateSdp(data);
  return data;
}

export function writeSdp(data: SignalSdp, origin: string): RTCSessionDescriptionInit {
  const { role, ufrag, pwd, mid, fingerprint, sctpPort, maxMessage, candidates } = data;
  const fp = fingerprint.map(byte => byte.toString(16).padStart(2, '0')).join(':').toUpperCase();
  const preferred = candidates.find(candidate => candidate.transport === 0);
  // An obscured host address uses the ICE placeholder, as in browser-generated SDP.
  const literal = preferred && preferred.address.kind < 2 ? preferred : undefined;
  const family = literal?.address.kind === 1 ? 'IP6' : 'IP4';
  const lines = [
    'v=0', `o=- ${origin} 1 IN IP4 127.0.0.1`, 's=-', 't=0 0', `a=group:BUNDLE ${mid}`,
    `m=application ${literal?.port ?? 9} UDP/DTLS/SCTP webrtc-datachannel`,
    `c=IN ${family} ${literal ? unpackAddress(literal.address) : '0.0.0.0'}`,
    `a=ice-ufrag:${ufrag}`, `a=ice-pwd:${pwd}`, `a=fingerprint:sha-256 ${fp}`, `a=setup:${ROLES[role]}`,
    `a=mid:${mid}`, `a=sctp-port:${sctpPort}`, `a=max-message-size:${maxMessage}`,
  ];
  for (const { foundation, priority, address, port, transport } of candidates) {
    const protocol = transport === 0 ? 'udp' : 'tcp';
    const tcp = transport === 0 ? '' : ' tcptype ' + TRANSPORTS[transport];
    lines.push(`a=candidate:${foundation} 1 ${protocol} ${priority} ${unpackAddress(address)} ${port} typ host${tcp}`);
  }
  lines.push('a=end-of-candidates', '');
  return { type: role === 0 ? 'offer' : 'answer', sdp: lines.join('\r\n') };
}
