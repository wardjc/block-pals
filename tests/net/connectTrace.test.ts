import { afterEach, expect, test, vi } from 'vitest';
import { askLocalNetwork, browserName, ConnectTrace } from '../../src/net/connectTrace';

const peer = (...reports: object[]) => ({ getStats: async () => new Map(reports.map((report, i) => [i, report])) }) as unknown as RTCPeerConnection;

test('the details tell silence from a one-way link, without an address', async () => {
  const trace = new ConnectTrace('visitor');
  trace.state('checking');
  await trace.sample(peer({ type: 'candidate-pair', state: 'in-progress', requestsSent: 7, requestsReceived: 0, responsesReceived: 0 }));
  expect(trace.words()).toMatch(/^visitor, \d+ s, calls sent: 7, heard the other: no, was answered: no, checking$/);
  await trace.sample(peer({ type: 'remote-candidate', candidateType: 'prflx', address: '192.168.1.20' }));
  expect(trace.words()).toContain('heard the other: yes, was answered: no');
  await trace.sample(peer({ type: 'candidate-pair', state: 'succeeded' }));
  trace.state('failed');
  trace.state('closed');
  expect(trace.words()).toMatch(/was answered: yes, failed$/);
  expect(trace.words()).not.toContain('192.168');
});

test('a browser without figures still gives details', async () => {
  const trace = new ConnectTrace('door');
  await trace.sample({ getStats: async () => { throw new Error('closed'); } } as unknown as RTCPeerConnection);
  expect(trace.words()).toMatch(/^door, 0 s, calls sent: 0, heard the other: no/);
});

test('browsers are told apart', () => {
  expect(browserName('Mozilla/5.0 (Android 16; Mobile; rv:150.0) Gecko/150.0 Firefox/150.0')).toBe('Firefox 150');
  expect(browserName('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36')).toBe('Chrome 146');
  expect(browserName('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Safari/537.36')).toBe('SamsungBrowser 29');
});

afterEach(() => vi.unstubAllGlobals());

test('asking waits for the answer, and asks nothing once it is settled', async () => {
  let state = 'prompt';
  let made = 0;
  const tried: string[] = [];
  vi.stubGlobal('navigator', { permissions: { query: async () => ({ state }) } });
  vi.stubGlobal('RTCPeerConnection', class {
    localDescription = {};
    constructor() { made++; }
    createDataChannel() {}
    async createOffer() { return {}; }
    async createAnswer() { return {}; }
    async setLocalDescription() {}
    async setRemoteDescription() {}
    async addIceCandidate(c: RTCIceCandidateInit) { tried.push(c.candidate!); setTimeout(() => { state = 'granted'; }, 20); }
    close() { made--; }
  });
  const { signal } = new AbortController();
  expect(await askLocalNetwork(signal)).toBe('granted');
  expect(tried).toHaveLength(1);
  expect(made).toBe(0);
  state = 'denied';
  expect(await askLocalNetwork(signal)).toBe('denied');
  expect(tried).toHaveLength(1);
  state = 'prompt';
  expect(await askLocalNetwork(signal, 0)).toBe('prompt');
});
