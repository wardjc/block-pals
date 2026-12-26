/** Why two devices that swapped codes may still not have met, judged only from the addresses in the codes. */
export type ConnectHint = 'hidden' | 'apart' | 'blocked';

const addresses = (sdp: string): string[] =>
  sdp.split(/\r?\n/).filter(line => line.startsWith('a=candidate:')).map(line => line.split(' ')[4]);
/** Home networks nearly always share the first three numbers. */
const networks = (list: string[]): string[] =>
  list.filter(address => /^\d+(\.\d+){3}$/.test(address)).map(address => address.slice(0, address.lastIndexOf('.')));

export function connectHint(local: string, remote: string): ConnectHint {
  const [mine, theirs] = [networks(addresses(local)), networks(addresses(remote))];
  // Until the camera is allowed a browser gives a made-up .local name, which many devices cannot look up.
  if (mine.length === 0 || theirs.length === 0) return 'hidden';
  return mine.some(network => theirs.includes(network)) ? 'blocked' : 'apart';
}
