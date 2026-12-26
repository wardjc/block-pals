export type IceAddress = { kind: 0 | 1 | 2 | 3; bytes: number[] };

const IPV4 = /^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/;
const MDNS = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){1,3}local$/i;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.local$/i;

const ipv4 = (address: string): number[] | null => {
  if (!IPV4.test(address)) return null;
  const bytes = address.split('.').map(Number);
  return bytes.every(byte => byte <= 255) ? bytes : null;
};

function ipv6(address: string): number[] | null {
  if (!address.includes(':') || address.length > 45) return null;
  if (address.includes('.')) {
    const colon = address.lastIndexOf(':');
    const tail = ipv4(address.slice(colon + 1));
    if (!tail) return null;
    address = address.slice(0, colon + 1) + [tail[0] * 256 + tail[1], tail[2] * 256 + tail[3]]
      .map(word => word.toString(16)).join(':');
  }
  const halves = address.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const words = [...left, ...Array<string>(missing).fill('0'), ...right];
  if (!words.every(word => /^[0-9a-f]{1,4}$/i.test(word))) return null;
  return words.flatMap(word => {
    const n = Number.parseInt(word, 16);
    return [n >>> 8, n & 255];
  });
}

export function packAddress(input: string): IceAddress | null {
  const address = input.toLowerCase();
  const v4 = ipv4(address);
  if (v4) return { kind: 0, bytes: v4 };
  const v6 = ipv6(address);
  if (v6) return { kind: 1, bytes: v6 };
  if (UUID.test(address)) {
    const hex = address.slice(0, -6).replaceAll('-', '');
    return { kind: 2, bytes: hex.match(/../g)!.map(pair => Number.parseInt(pair, 16)) };
  }
  if (address.length <= 100 && MDNS.test(address)) {
    return { kind: 3, bytes: Array.from(address, char => char.charCodeAt(0)) };
  }
  return null;
}

export function unpackAddress({ kind, bytes }: IceAddress): string {
  if (kind === 0) return bytes.join('.');
  if (kind === 1) {
    const words = [];
    for (let i = 0; i < bytes.length; i += 2) words.push((bytes[i] * 256 + bytes[i + 1]).toString(16));
    return words.join(':');
  }
  if (kind === 2) {
    const hex = bytes.map(byte => byte.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-') + '.local';
  }
  return String.fromCharCode(...bytes);
}
