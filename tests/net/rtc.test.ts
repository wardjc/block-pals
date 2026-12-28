import { expect, test, vi } from 'vitest';
import { LISTEN_MS, openVisitDoor, answerVisit } from '../../src/net/rtc';
import { encodeSignal } from '../../src/net/signalling';
import { sample } from './sdpSamples';

class Channel extends EventTarget {
  label = 'block-pals';
  ordered = true;
  negotiated = false;
  maxRetransmits = null;
  maxPacketLifeTime = null;
  readyState = 'connecting';
  bufferedAmount = 0;
  bufferedAmountLowThreshold = 0;
  sent: string[] = [];
  send(data: string) { this.sent.push(data); }
  open() { this.readyState = 'open'; this.dispatchEvent(new Event('open')); }
  close() { this.readyState = 'closed'; this.dispatchEvent(new Event('close')); }
}

class Peer extends EventTarget {
  iceGatheringState = 'gathering';
  connectionState = 'new';
  iceConnectionState = 'new';
  localDescription?: RTCSessionDescriptionInit;
  remoteDescription?: RTCSessionDescriptionInit;
  channel = new Channel();
  options?: RTCDataChannelInit;
  createDataChannel(_name: string, options: RTCDataChannelInit) {
    this.options = options;
    return this.channel;
  }
  async createOffer() { return sample(); }
  async createAnswer() { return sample(undefined, 'answer'); }
  async setLocalDescription(description: RTCSessionDescriptionInit) {
    this.localDescription = { ...description, sdp: description.sdp?.replace(/^a=candidate:.*\r\n/gm, '') };
  }
  async setRemoteDescription(description: RTCSessionDescriptionInit) { this.remoteDescription = description; }
  gathered(type: 'offer' | 'answer') {
    this.localDescription = sample(undefined, type);
    this.iceGatheringState = 'complete';
    this.dispatchEvent(new Event('icegatheringstatechange'));
  }
  tried: RTCIceCandidateInit[] = [];
  async addIceCandidate(candidate: RTCIceCandidateInit) { this.tried.push(candidate); }
  async getStats() { return new Map(); }
  close() { this.connectionState = 'closed'; }
}

function adapter() {
  const peer = new Peer();
  const peerFactory = vi.fn(() => peer as unknown as RTCPeerConnection);
  return { peer, peerFactory };
}

test('RTC waits for ICE, binds the answer, and drains in order under back-pressure', async () => {
  const { peer, peerFactory } = adapter();
  const door = openVisitDoor(peerFactory);
  try {
    const made = vi.fn();
    void door.code.then(made);
    await vi.waitFor(() => expect(peer.localDescription).toBeDefined());
    expect(made).not.toHaveBeenCalled();
    expect(peerFactory).toHaveBeenCalledWith({ iceServers: [] });
    expect(peer.options).toEqual({ ordered: true });
    peer.gathered('offer');
    await door.code;
    await expect(door.acceptAnswer(encodeSignal(sample(undefined, 'answer'), 'f'.repeat(32)))).rejects.toThrow();
    const connected = door.acceptAnswer(encodeSignal(sample(undefined, 'answer'), door.offer.id));
    peer.channel.open();
    const transport = await connected;
    peer.channel.bufferedAmount = 1_000_000;
    const first = transport.send('first');
    const second = transport.send('second');
    expect(peer.channel.sent).toEqual([]);
    peer.channel.bufferedAmount = 0;
    peer.channel.dispatchEvent(new Event('bufferedamountlow'));
    await Promise.all([first, second]);
    expect(peer.channel.sent).toEqual(['first', 'second']);
    await expect(door.acceptAnswer(encodeSignal(sample(undefined, 'answer'), door.offer.id))).rejects.toThrow();
    peer.channel.bufferedAmount = 1_000_000;
    const pending = expect(transport.send('held')).rejects.toThrow();
    transport.close();
    await pending;
    expect(peer.connectionState).toBe('closed');
    expect(peer.channel.readyState).toBe('closed');
  } finally { door.close(); }
});

test('the visitor waits five minutes for its code to be scanned, then both resources close', async () => {
  vi.useFakeTimers();
  try {
    const { peer, peerFactory } = adapter();
    const visitor = answerVisit(encodeSignal(sample(), '1'.repeat(32)), peerFactory);
    const closed = expect(visitor.connected).rejects.toThrow(/timed out/);
    expect(peerFactory).toHaveBeenCalledWith({ iceServers: [] });
    const event = Object.assign(new Event('datachannel'), { channel: peer.channel });
    peer.dispatchEvent(event);
    await vi.advanceTimersByTimeAsync(1);
    peer.gathered('answer');
    await visitor.code;
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    expect(peer.connectionState).toBe('new');
    await vi.advanceTimersByTimeAsync(60_000);
    await closed;
    expect(peer.connectionState).toBe('closed');
    expect(peer.channel.readyState).toBe('closed');
  } finally { vi.useRealTimers(); }
});

test('an established RTC link keeps its ordered channel during a brief interruption', async () => {
  const { RtcChannel } = await import('../../src/net/rtcChannel');
  const { peer, peerFactory } = adapter();
  const rtc = new RtcChannel(peerFactory(), true);
  try {
    peer.channel.open();
    const transport = await rtc.connected;
    const states: boolean[] = [];
    transport.onLink?.(online => states.push(online));
    peer.iceConnectionState = 'disconnected';
    peer.dispatchEvent(new Event('iceconnectionstatechange'));
    const sent = transport.send('patch');
    expect(transport.canSendFrame).toBe(false);
    expect(peer.channel.readyState).toBe('open');
    expect(peer.channel.sent).toEqual([]);
    peer.iceConnectionState = 'connected';
    peer.dispatchEvent(new Event('iceconnectionstatechange'));
    await sent;
    expect(states).toEqual([true, false, true]);
    expect(peer.channel.sent).toEqual(['patch']);
    expect(transport.canSendFrame).toBe(true);
    peer.channel.bufferedAmount = 8_192;
    expect(transport.canSendFrame).toBe(false);
  } finally { rtc.close(); }
});

test('the visitor leaves the first call to the host, however long code 2 takes to scan', async () => {
  const { peer, peerFactory } = adapter();
  const visitor = answerVisit(encodeSignal(sample(), '1'.repeat(32)), peerFactory);
  const closed = visitor.connected.catch(() => undefined);
  try {
    await vi.waitFor(() => expect(peer.remoteDescription).toBeDefined());
    expect(peer.remoteDescription?.sdp).toContain('a=setup:active');
    expect(peer.remoteDescription?.sdp).not.toContain('a=setup:actpass');
  } finally { visitor.close(); await closed; }
});

test('a new link that says it failed for a moment still connects', async () => {
  vi.useFakeTimers();
  const { RtcChannel, FAILED_MS } = await import('../../src/net/rtcChannel');
  const { peer, peerFactory } = adapter();
  const rtc = new RtcChannel(peerFactory(), true);
  const say = (state: string) => { peer.connectionState = state; peer.dispatchEvent(new Event('connectionstatechange')); };
  try {
    say('failed');
    await vi.advanceTimersByTimeAsync(FAILED_MS - 1);
    say('connecting');
    await vi.advanceTimersByTimeAsync(FAILED_MS * 2);
    peer.channel.open();
    await expect(rtc.connected).resolves.toBe(rtc);
  } finally { rtc.close(); vi.useRealTimers(); }
});

test('a new link that stays failed is given up', async () => {
  vi.useFakeTimers();
  const { RtcChannel, FAILED_MS } = await import('../../src/net/rtcChannel');
  const { peer, peerFactory } = adapter();
  const rtc = new RtcChannel(peerFactory(), true);
  const ended = expect(rtc.connected).rejects.toThrow(/ended/);
  try {
    peer.connectionState = 'failed';
    peer.dispatchEvent(new Event('connectionstatechange'));
    await vi.advanceTimersByTimeAsync(FAILED_MS);
    await ended;
    expect(peer.connectionState).toBe('closed');
  } finally { rtc.close(); vi.useRealTimers(); }
});

test('a waiting visitor outlasts a failed link, keeps trying the same device, and stops once it is closed', async () => {
  vi.useFakeTimers();
  const { peer, peerFactory } = adapter();
  const visitor = answerVisit(encodeSignal(sample(), '1'.repeat(32)), peerFactory);
  const ended = expect(visitor.connected).rejects.toThrow(/closed/);
  try {
    await vi.advanceTimersByTimeAsync(1);
    peer.gathered('answer');
    await visitor.code;
    peer.connectionState = 'failed';
    peer.dispatchEvent(new Event('connectionstatechange'));
    await vi.advanceTimersByTimeAsync(LISTEN_MS * 15);
    expect(peer.connectionState).toBe('failed');
    expect(peer.tried).toHaveLength(15);
    const address = /^a=candidate:\S+ 1 udp \d+ (\S+) /m.exec(sample().sdp!)![1];
    expect(peer.tried.every(({ candidate }) => candidate!.split(' ')[4] === address)).toBe(true);
    expect(new Set(peer.tried.map(({ candidate }) => candidate)).size).toBe(15);
    visitor.close();
    await ended;
    await vi.advanceTimersByTimeAsync(LISTEN_MS * 3);
    expect(peer.tried).toHaveLength(15);
  } finally { visitor.close(); vi.useRealTimers(); }
});
