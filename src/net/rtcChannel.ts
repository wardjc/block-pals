import { ConnectTrace } from './connectTrace';
import { MAX_MESSAGE_BYTES, wireBytes } from './protocol';
import type { Transport } from './transport';

const LABEL = 'block-pals';
const HIGH_WATER = 256 * 1024;
const MAX_QUEUE = 32;
const WAIT_MS = 20_000;
/** A new connection may say it has failed for a moment and then work: only a failure that lasts this long counts. */
export const FAILED_MS = 5_000;

type Send = { data: string; bytes: number; resolve: () => void; reject: (reason: Error) => void };

export class RtcChannel implements Transport {
  private readonly life = new AbortController();
  private readonly sends: Send[] = [];
  private readonly inbox: string[] = [];
  private readonly messages = new Set<(data: string) => void>();
  private readonly closes = new Set<() => void>();
  private readonly links = new Set<(online: boolean) => void>();
  private online = true;
  private established = false;
  private channel?: RTCDataChannel;
  private timer?: ReturnType<typeof setTimeout>;
  private failing?: ReturnType<typeof setTimeout>;
  private failure?: Error;
  readonly trace: ConnectTrace;
  private readonly sampling: ReturnType<typeof setInterval>;
  private resolveOpen!: (transport: Transport) => void;
  private rejectOpen!: (error: Error) => void;
  readonly connected = new Promise<Transport>((resolve, reject) => {
    this.resolveOpen = resolve;
    this.rejectOpen = reject;
  });

  constructor(readonly peer: RTCPeerConnection, host: boolean) {
    void this.connected.catch(() => {});
    this.trace = new ConnectTrace(host ? 'door' : 'visitor');
    this.sampling = setInterval(() => void this.trace.sample(peer), 1_000);
    const options = { signal: this.life.signal };
    const stateChanged = () => {
      const state = peer.connectionState;
      const ice = peer.iceConnectionState;
      const failed = state === 'failed' || ice === 'failed';
      this.trace.state(ice);
      if (state === 'closed' || ice === 'closed') {
        this.stop(new Error('Visit connection ended'));
        return;
      }
      // While code 2 is being scanned one side is already calling and the other cannot answer yet. Chrome then
      // reports 'failed' just as the answer arrives, even though the next call gets through.
      if (!failed || this.established) {
        clearTimeout(this.failing);
        this.failing = undefined;
      } else if (host) {
        // The visitor waits instead: it cannot know when its code is scanned, and an arriving call revives it.
        this.failing ??= setTimeout(() => this.stop(new Error('Visit connection ended')), FAILED_MS);
      }
      const online = !failed && state !== 'disconnected' && ice !== 'disconnected';
      if (online === this.online) return;
      this.online = online;
      for (const listener of this.links) listener(online);
      if (online) this.drain();
    };
    peer.addEventListener('connectionstatechange', stateChanged, options);
    peer.addEventListener('iceconnectionstatechange', stateChanged, options);
    peer.addEventListener('datachannel', event => {
      if (host || this.channel) event.channel.close();
      else this.attach(event.channel);
    }, options);
    if (host) {
      try {
        this.attach(peer.createDataChannel(LABEL, { ordered: true }));
      } catch (error) {
        this.close();
        throw error;
      }
    }
  }

  private attach(channel: RTCDataChannel): void {
    this.channel = channel;
    if (channel.label !== LABEL || !channel.ordered || channel.negotiated
      || channel.maxRetransmits !== null || channel.maxPacketLifeTime !== null) {
      this.stop(new Error('Invalid visit channel'));
      return;
    }
    const options = { signal: this.life.signal };
    const opened = () => {
      this.established = true;
      clearInterval(this.sampling);
      clearTimeout(this.timer);
      clearTimeout(this.failing);
      this.resolveOpen(this);
    };
    channel.bufferedAmountLowThreshold = HIGH_WATER - MAX_MESSAGE_BYTES;
    channel.addEventListener('bufferedamountlow', () => this.drain(), options);
    channel.addEventListener('open', opened, options);
    channel.addEventListener('error', () => this.stop(new Error('Visit channel failed')), options);
    channel.addEventListener('close', () => this.close(), options);
    channel.addEventListener('message', event => {
      const data = event.data;
      if (typeof data !== 'string' || data.length > MAX_MESSAGE_BYTES || wireBytes(data) > MAX_MESSAGE_BYTES) return;
      if (this.messages.size > 0) {
        for (const listener of this.messages) listener(data);
      } else if (this.inbox.length < MAX_QUEUE) {
        this.inbox.push(data);
      } else {
        this.stop(new Error('Visit receive queue is full'));
      }
    }, options);
    if (channel.readyState === 'open') opened();
    if (channel.readyState === 'closed') this.close();
  }

  startConnectLimit(ms = WAIT_MS): void {
    if (this.failure || this.channel?.readyState === 'open') return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.stop(new Error('Visit connection timed out')), ms);
  }

  /** Bound gathering separately from the time the other person takes to scan a code. */
  async gather(description: () => Promise<RTCSessionDescriptionInit>): Promise<RTCSessionDescriptionInit> {
    const timer = setTimeout(() => this.stop(new Error('Visit ICE gathering timed out')), WAIT_MS);
    try {
      await this.untilClosed(async () => {
        await this.peer.setLocalDescription(await description());
        if (this.peer.iceGatheringState === 'complete') return;
        await new Promise<void>(resolve => {
          const ready = () => {
            if (this.peer.iceGatheringState !== 'complete') return;
            this.peer.removeEventListener('icegatheringstatechange', ready);
            resolve();
          };
          this.peer.addEventListener('icegatheringstatechange', ready, { signal: this.life.signal });
        });
      });
      const local = this.peer.localDescription;
      if (!local) throw new Error('Missing visit description');
      return local;
    } finally {
      clearTimeout(timer);
    }
  }

  async untilClosed<T>(run: () => Promise<T>): Promise<T> {
    if (this.failure) throw this.failure;
    let cancel: () => void = () => {};
    const closed = new Promise<never>((_, reject) => {
      cancel = () => reject(this.failure);
      this.life.signal.addEventListener('abort', cancel, { once: true });
    });
    try {
      return await Promise.race([closed, run()]);
    } finally {
      this.life.signal.removeEventListener('abort', cancel);
    }
  }

  send(data: string): Promise<void> {
    const size = wireBytes(data);
    if (this.failure || this.channel?.readyState !== 'open' || size > MAX_MESSAGE_BYTES || this.sends.length >= MAX_QUEUE) {
      return Promise.reject(new Error('Cannot send visit message'));
    }
    return new Promise((resolve, reject) => {
      this.sends.push({ data, bytes: size, resolve, reject });
      this.drain();
    });
  }

  private drain(): void {
    const channel = this.channel;
    while (this.online && channel?.readyState === 'open' && this.sends.length > 0) {
      const next = this.sends[0];
      if (channel.bufferedAmount + next.bytes > HIGH_WATER) return;
      try {
        channel.send(next.data);
      } catch {
        this.stop(new Error('Visit send failed'));
        return;
      }
      this.sends.shift();
      next.resolve();
    }
  }

  /** Leave room for reliable edits and replies. Skip a stale picture before building it. */
  get canSendFrame(): boolean {
    return this.online && this.channel?.readyState === 'open' && this.sends.length === 0
      && this.channel.bufferedAmount < 8_192;
  }

  onLink(listener: (online: boolean) => void): () => void {
    if (!this.failure) this.links.add(listener);
    listener(this.online && !this.failure);
    return () => { this.links.delete(listener); };
  }

  onMessage(listener: (data: string) => void): () => void {
    if (!this.failure) {
      this.messages.add(listener);
      for (const data of this.inbox.splice(0)) {
        if (this.failure || !this.messages.has(listener)) break;
        listener(data);
      }
    }
    return () => { this.messages.delete(listener); };
  }

  onClose(listener: () => void): () => void {
    if (this.failure) listener();
    else this.closes.add(listener);
    return () => { this.closes.delete(listener); };
  }

  close(): void { this.stop(new Error('Visit closed')); }

  private stop(error: Error): void {
    if (this.failure) return;
    this.failure = error;
    this.trace.stop();
    clearInterval(this.sampling);
    clearTimeout(this.timer);
    clearTimeout(this.failing);
    this.life.abort();
    this.rejectOpen(error);
    for (const next of this.sends.splice(0)) next.reject(error);
    this.inbox.length = 0;
    this.messages.clear();
    this.links.clear();
    this.channel?.close();
    this.peer.close();
    const listeners = [...this.closes];
    this.closes.clear();
    for (const listener of listeners) listener();
  }
}
