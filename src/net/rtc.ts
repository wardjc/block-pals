import { connectHint, type ConnectHint } from './connectHint';
import { RtcChannel } from './rtcChannel';
import { decodeSignal, encodeSignal } from './signalling';
import type { Transport } from './transport';
import { OFFER_LIFETIME_MS, VisitOffer } from './visitOffer';

type PeerFactory = (configuration: RTCConfiguration) => RTCPeerConnection;
/** How often a waiting visitor is given one more address to try. */
export const LISTEN_MS = 4_000;
const browserPeer: PeerFactory = configuration => new RTCPeerConnection(configuration);

export function openVisitDoor(createPeer: PeerFactory = browserPeer): {
  offer: VisitOffer;
  code: Promise<string>;
  acceptAnswer(code: string): Promise<Transport>;
  /** After a failed connection: the likeliest reason. */
  hint(): ConnectHint;
  /** After a failed connection: what this side saw. */
  details(): string;
  close(): void;
} {
  const offer = new VisitOffer();
  const rtc = new RtcChannel(createPeer({ iceServers: [] }), true);
  let answered = false;
  let local = '', remote = '';
  const expiry = setTimeout(() => rtc.close(), offer.remaining);
  rtc.onClose(() => {
    clearTimeout(expiry);
    offer.close();
  });
  const code = rtc.gather(() => rtc.peer.createOffer()).then(description => {
    local = description.sdp ?? '';
    return encodeSignal(description, offer.id);
  });
  void code.catch(() => rtc.close());
  return {
    offer, code,
    async acceptAnswer(answerCode) {
      const answer = decodeSignal(answerCode);
      if (answered || offer.remaining === 0 || answer?.sessionId !== offer.id || answer.description.type !== 'answer') {
        throw new Error('Invalid or expired visit answer');
      }
      answered = true;
      remote = answer.description.sdp ?? '';
      clearTimeout(expiry);
      rtc.startConnectLimit();
      try {
        await rtc.untilClosed(async () => {
          await code;
          await rtc.peer.setRemoteDescription(answer.description);
        });
        return await rtc.connected;
      } catch (error) {
        rtc.close();
        throw error;
      }
    },
    hint: () => connectHint(local, remote),
    details: () => rtc.trace.words(),
    close: () => rtc.close(),
  };
}

export function answerVisit(offerCode: string, createPeer: PeerFactory = browserPeer): {
  sessionId: string;
  code: Promise<string>;
  connected: Promise<Transport>;
  hint(): ConnectHint;
  details(): string;
  close(): void;
} {
  const offer = decodeSignal(offerCode);
  if (offer?.description.type !== 'offer') throw new Error('Invalid visit offer');
  const rtc = new RtcChannel(createPeer({ iceServers: [] }), false);
  let local = '';
  const code = rtc.gather(async () => {
    // The host speaks first once it has code 2. Left to choose, this side would start now, while nobody can answer, and
    // then call less and less often: after a slow scan the next call could come too late.
    await rtc.peer.setRemoteDescription({ type: 'offer', sdp: offer.description.sdp?.replace('a=setup:actpass', 'a=setup:active') });
    return rtc.peer.createAnswer();
  }).then(description => {
    local = description.sdp ?? '';
    const answer = encodeSignal(description, offer.sessionId);
    // The host still has to scan this code, so wait as long as the door can stay open.
    rtc.startConnectLimit(OFFER_LIFETIME_MS);
    keepListening(rtc, offer.description.sdp ?? '');
    return answer;
  });
  void code.catch(() => rtc.close());
  return { sessionId: offer.sessionId, code, connected: rtc.connected,
    hint: () => connectHint(local, offer.description.sdp ?? ''), details: () => rtc.trace.words(), close: () => rtc.close() };
}

/**
 * A browser gives up when nothing answers for a while: Firefox after about 11 seconds, for good. The host may not be able to
 * answer until it has scanned code 2, so keep one more port of the same device to try until it calls. Nothing listens there.
 */
function keepListening(rtc: RtcChannel, sdp: string): void {
  const address = /^a=candidate:\S+ 1 udp \d+ (\S+) /im.exec(sdp)?.[1];
  const mid = /^a=mid:(\S+)/m.exec(sdp)?.[1];
  if (!address) return;
  let port = 20_000;
  const timer = setInterval(() => {
    port++;
    void rtc.peer.addIceCandidate({ candidate: `candidate:${port} 1 udp ${port} ${address} ${port} typ host`, sdpMid: mid })
      .catch(() => {});
  }, LISTEN_MS);
  const stop = () => clearInterval(timer);
  rtc.onClose(stop);
  void rtc.connected.then(stop, stop);
}
