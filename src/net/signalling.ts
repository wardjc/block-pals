import type { IceAddress } from './iceAddress';
import { isSessionId } from './protocol';
import { check, MAX_CANDIDATES, readSdp, validateSdp, writeSdp, type Candidate } from './signalSdp';

const SIGNAL_VERSION = 1;
const MAX_CODE = 2_000;
const hex = (bytes: readonly number[]) => bytes.map(byte => byte.toString(16).padStart(2, '0')).join('');
const unhex = (value: string) => value.match(/../g)!.map(pair => Number.parseInt(pair, 16));
const uint16 = (n: number) => [n >>> 8, n & 255];
const uint32 = (n: number) => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255];
const text = (str: string) => [str.length, ...Array.from(str, char => char.charCodeAt(0))];
const base64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

export function newSessionId(): string {
  return hex([...crypto.getRandomValues(new Uint8Array(16))]);
}

/** Version, role, session id, ICE credentials, fingerprint, media parameters, then ICE candidates. */
export function encodeSignal(description: RTCSessionDescriptionInit, sessionId: string): string {
  check(isSessionId(sessionId));
  const sdp = readSdp(description);
  const bytes = [SIGNAL_VERSION, sdp.role, ...unhex(sessionId), ...text(sdp.ufrag), ...text(sdp.pwd),
    ...sdp.fingerprint, ...text(sdp.mid), ...uint16(sdp.sctpPort), ...uint32(sdp.maxMessage), sdp.candidates.length];
  for (const { foundation, transport, priority, port, address } of sdp.candidates) {
    bytes.push(foundation, transport * 4 + address.kind, ...uint32(priority), ...uint16(port));
    if (address.kind === 3) bytes.push(address.bytes.length);
    bytes.push(...address.bytes);
  }
  const code = base64(bytes);
  check(code.length <= MAX_CODE);
  return code;
}

class SignalReader {
  private offset = 0;
  constructor(private readonly bytes: number[]) {}

  take(count: number): number[] {
    check(this.offset + count <= this.bytes.length);
    const result = this.bytes.slice(this.offset, this.offset + count);
    this.offset += count;
    return result;
  }

  byte(): number { return this.take(1)[0]; }
  number(bytes: number): number { return this.take(bytes).reduce((n, byte) => n * 256 + byte, 0); }
  string(): string { return String.fromCharCode(...this.take(this.byte())); }
  get done(): boolean { return this.offset === this.bytes.length; }
}

export function decodeSignal(code: unknown): { sessionId: string; description: RTCSessionDescriptionInit } | null {
  if (typeof code !== 'string' || code.length > MAX_CODE || !/^[a-zA-Z0-9_-]+$/.test(code)) return null;
  try {
    const bytes = Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
    check(base64(bytes) === code);
    const reader = new SignalReader(bytes);
    check(reader.byte() === SIGNAL_VERSION);
    const role = reader.byte();
    const sessionId = hex(reader.take(16));
    const ufrag = reader.string(), pwd = reader.string(), fingerprint = reader.take(32), mid = reader.string();
    const sctpPort = reader.number(2), maxMessage = reader.number(4);
    const count = reader.byte();
    check(count <= MAX_CANDIDATES);
    const candidates: Candidate[] = [];
    for (let i = 0; i < count; i++) {
      const foundation = reader.byte(), flags = reader.byte();
      const priority = reader.number(4), port = reader.number(2);
      check(priority <= 0x7fffffff);
      const kind = (flags & 3) as IceAddress['kind'];
      const address = { kind, bytes: reader.take(kind === 3 ? reader.byte() : kind === 0 ? 4 : 16) };
      candidates.push({ foundation, transport: flags >>> 2, priority, port, address });
    }
    check(reader.done);
    const data = { role, ufrag, pwd, fingerprint, mid, sctpPort, maxMessage, candidates };
    validateSdp(data);
    // SDP's origin id is numeric. Both descriptions use stable but distinct ids for the same visit.
    const origin = (BigInt('0x' + sessionId.slice(0, 15)) * 2n + BigInt(Number(role !== 0))).toString();
    return { sessionId, description: writeSdp(data, origin) };
  } catch {
    return null;
  }
}
