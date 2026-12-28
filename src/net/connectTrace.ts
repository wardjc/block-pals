/** What a connection attempt saw, for the small print of a failure message. It holds no address and is not sent anywhere. */
export class ConnectTrace {
  private heard = false;
  private answered = false;
  /** Most calls sent by one route. Chrome sends none at all while it lacks the local network permission. */
  private sent = 0;
  private last = 'new';
  private readonly started = Date.now();
  private ended = 0;

  constructor(private readonly role: 'door' | 'visitor') {}

  state(ice: string): void { if (ice !== 'closed') this.last = ice; }

  async sample(peer: RTCPeerConnection): Promise<void> {
    try {
      (await peer.getStats()).forEach(report => {
        // A 'prflx' address is one learned from a call that arrived.
        if (report.type === 'remote-candidate' && report.candidateType === 'prflx') this.heard = true;
        if (report.type !== 'candidate-pair') return;
        if (report.requestsReceived > 0) this.heard = true;
        this.sent = Math.max(this.sent, report.requestsSent ?? 0);
        if (report.responsesReceived > 0 || report.state === 'succeeded') this.answered = true;
      });
    } catch { /* Closed, or this browser keeps no figures. */ }
  }

  stop(): void { this.ended ||= Date.now(); }

  words(): string {
    const seconds = Math.round(((this.ended || Date.now()) - this.started) / 1000);
    return [this.role, `${seconds} s`, `calls sent: ${this.sent}`, `heard the other: ${this.heard ? 'yes' : 'no'}`,
      `was answered: ${this.answered ? 'yes' : 'no'}`, this.last].join(', ');
  }
}

/** Newer browsers can ask before a page talks to other devices on the Wi-Fi. */
export async function localNetworkPermission(): Promise<string> {
  for (const name of ['local-network', 'local-network-access']) {
    try { return (await navigator.permissions.query({ name: name as PermissionName })).state; }
    catch { /* Another name, or none. */ }
  }
  return 'none';
}

/** An ordinary home address: nothing needs to be there. Offering it is what makes the browser ask. */
const HOME_ADDRESS = '192.168.1.1';

/**
 * Makes a browser that guards the Wi-Fi ask its question now, while someone is looking, instead of silently sending nothing
 * later. Settles once it is answered, or after a while in a browser that has no need to ask.
 */
export async function askLocalNetwork(signal: AbortSignal, wait = 6_000): Promise<string> {
  const before = await localNetworkPermission();
  if (before !== 'prompt') return before;
  const [caller, other] = [new RTCPeerConnection(), new RTCPeerConnection()];
  try {
    caller.createDataChannel('ask');
    await caller.setLocalDescription(await caller.createOffer());
    await other.setRemoteDescription(caller.localDescription!);
    await other.setLocalDescription(await other.createAnswer());
    await caller.setRemoteDescription(other.localDescription!);
    await caller.addIceCandidate({ candidate: `candidate:1 1 udp 1 ${HOME_ADDRESS} 9 typ host`, sdpMLineIndex: 0 });
    for (const end = Date.now() + wait; Date.now() < end && !signal.aborted;) {
      const state = await localNetworkPermission();
      if (state !== 'prompt') return state;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  } catch { /* Joining still tries. */ }
  finally { caller.close(); other.close(); }
  return localNetworkPermission();
}

export function browserName(agent = navigator.userAgent): string {
  const found = /(Firefox|SamsungBrowser|EdgA?|OPR|Chrome|Version)\/(\d+)/.exec(agent.replace(/Chrome(\/\d+.*(SamsungBrowser|EdgA?|OPR))/, '$1'));
  return found ? `${found[1] === 'Version' ? 'Safari' : found[1]} ${found[2]}` : 'browser unknown';
}
