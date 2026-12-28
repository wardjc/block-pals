import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Music, MAX_ALIVE, DUCK_LEVEL, LEVELS, FADE_S, moodFor, type MusicState } from '../../src/audio/music';

/** A fake context that counts what is created against what is disconnected, and ends oscillators as time passes. */
class Param {
  value: number;
  events: { type: string; v: number; t: number }[] = [];
  constructor(v = 1) { this.value = v; }
  setValueAtTime(v: number, t: number) { this.events.push({ type: 'set', v, t }); }
  linearRampToValueAtTime(v: number, t: number) { this.events.push({ type: 'linear', v, t }); }
  exponentialRampToValueAtTime(v: number, t: number) { this.events.push({ type: 'exp', v, t }); }
  cancelScheduledValues(t: number) { this.events = this.events.filter(e => e.t < t); }
  /** Where the automation ends up. */
  get target(): number { return this.events.at(-1)?.v ?? this.value; }
}
class Node {
  out: Node | null = null;
  disconnected = false;
  connect(n: Node) { this.out = n; }
  disconnect() { this.disconnected = true; }
}
class Gain extends Node { gain = new Param(); }
class Osc extends Node {
  type = '';
  frequency = new Param(0);
  startAt = 0;
  stopAt = Infinity;
  done = false;
  onended: (() => void) | null = null;
  start(t: number) { this.startAt = t; }
  stop(t = 0) { this.stopAt = t; }
}
class Ctx {
  currentTime = 0;
  state = 'running';
  gains: Gain[] = [];
  oscs: Osc[] = [];
  createGain() { const g = new Gain(); this.gains.push(g); return g; }
  createOscillator() { const o = new Osc(); this.oscs.push(o); return o; }
  get created() { return this.gains.length + this.oscs.length; }
  get disconnected() { return [...this.gains, ...this.oscs].filter(n => n.disconnected).length; }
  get alive() { return this.oscs.filter(o => !o.disconnected).length; }
  flush() {
    for (const o of this.oscs) if (!o.done && o.stopAt <= this.currentTime) { o.done = true; o.onended?.(); }
  }
}

let ctx: Ctx;
let master: Node;
let audioCalls: number;
let music: Music;
let state: MusicState;
let maxAlive: number;
const calm = (): MusicState => ({ mood: 'home', speaking: false, silent: false });

function make(setting: 'off' | 'quiet' | 'normal' = 'quiet') {
  return new Music({
    setting,
    seed: 5,
    audio: () => { audioCalls++; return { ctx: ctx as unknown as AudioContext, out: master as unknown as AudioNode }; },
  });
}
/** Runs the clock: context time and timers together, updating as the frame loop would. */
function run(seconds: number) {
  for (let i = 0; i < seconds * 10; i++) {
    ctx.currentTime += 0.1;
    vi.advanceTimersByTime(100);
    music.update(state);
    ctx.flush();
    maxAlive = Math.max(maxAlive, ctx.alive);
  }
}
/** The gain chain a note goes through, note envelope first. */
const chain = (o: Osc): Gain[] => { const c: Gain[] = []; for (let n = o.out; n && n !== master; n = n.out) c.push(n as Gain); return c; };
const lastChain = () => chain(ctx.oscs.at(-1)!);
const duckGain = () => lastChain()[2].gain;
const levelGain = () => lastChain()[3].gain;

beforeEach(() => {
  vi.useFakeTimers();
  ctx = new Ctx(); master = new Node(); audioCalls = 0; maxAlive = 0;
  state = calm();
  music = make();
});
afterEach(() => { music.dispose(); vi.useRealTimers(); });

describe('when music may sound', () => {
  it('never touches audio while locked or silent (before the first tap, loading, picker, break)', () => {
    state = { ...calm(), silent: true };
    run(30);
    expect(audioCalls).toBe(0);
    expect(ctx.created).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts once allowed, from one timer, through its own gains into the shared master', () => {
    run(5);
    expect(ctx.oscs.length).toBeGreaterThan(0);
    expect(vi.getTimerCount()).toBe(1);
    expect(lastChain()).toHaveLength(4); // note, mood section, duck, level
    expect(lastChain()[3].out).toBe(master);
  });

  it('schedules only a short way ahead', () => {
    for (let i = 0; i < 300; i++) {
      run(0.1);
      for (const o of ctx.oscs) expect(o.startAt - ctx.currentTime).toBeLessThan(2);
    }
  });

  it('keeps at most 12 oscillators alive and cleans up each note as it ends', () => {
    run(600);
    expect(ctx.oscs.length).toBeGreaterThan(100);
    expect(maxAlive).toBeLessThanOrEqual(MAX_ALIVE);
    expect(MAX_ALIVE).toBe(12);
    expect(ctx.oscs.filter(o => o.done).every(o => o.disconnected && o.out!.disconnected)).toBe(true);
    expect(ctx.alive).toBeLessThanOrEqual(MAX_ALIVE);
  });

  it('plays for a minute or two, then rests for a minute or more, again and again', () => {
    const spans: { playing: boolean; s: number }[] = [];
    for (let i = 0; i < 900; i++) {
      run(1);
      const playing = music.status().phase === 'play';
      if (spans.at(-1)?.playing === playing) spans.at(-1)!.s++;
      else spans.push({ playing, s: 1 });
    }
    const whole = spans.slice(0, -1);
    expect(whole.length).toBeGreaterThanOrEqual(4);
    for (const span of whole) {
      expect(span.s).toBeGreaterThanOrEqual(58);
      expect(span.s).toBeLessThanOrEqual(130);
    }
    expect(spans[0].playing).toBe(true);
  });

  it('is silent during a rest', () => {
    while (music.status().phase !== 'rest') run(1);
    run(8);
    const before = ctx.oscs.length;
    run(40);
    expect(ctx.oscs.length).toBe(before);
    expect(ctx.alive).toBe(0);
  });

  it('off makes nothing; turning it on starts at once and off again stops', () => {
    music.dispose();
    music = make('off');
    run(10);
    expect(ctx.created).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    music.setSetting('normal');
    expect(ctx.oscs.length).toBeGreaterThan(0);
    expect(levelGain().target).toBeCloseTo(LEVELS.normal);
    music.setSetting('quiet');
    expect(levelGain().target).toBeCloseTo(LEVELS.quiet);
    expect(LEVELS.quiet).toBeLessThan(LEVELS.normal);
    music.setSetting('off');
    expect(vi.getTimerCount()).toBe(0);
    run(2);
    expect(ctx.disconnected).toBe(ctx.created);
  });
});

describe('ducking under speech', () => {
  it('drops at once when anyone speaks and eases back about a second after', () => {
    run(4);
    const duck = duckGain();
    const t = ctx.currentTime;
    state = { ...calm(), speaking: true };
    music.update(state);
    expect(duck.target).toBe(DUCK_LEVEL);
    expect(duck.events.at(-1)!.t - t).toBeLessThanOrEqual(0.15);
    run(3);
    const quietAt = ctx.currentTime;
    state = calm();
    music.update(state);
    const back = duck.events.at(-1)!;
    expect(back.v).toBe(1);
    expect(back.t - quietAt).toBeGreaterThan(0.8);
    expect(back.t - quietAt).toBeLessThan(2);
    // it holds low for a moment first: a gap between two lines does not pump
    expect(duck.events.at(-2)!.v).toBe(DUCK_LEVEL);
    expect(duck.events.at(-2)!.t - quietAt).toBeGreaterThanOrEqual(0.5);
  });

  it('starts ducked when somebody is already speaking', () => {
    state = { ...calm(), speaking: true };
    run(2);
    expect(duckGain().target).toBe(DUCK_LEVEL);
  });
});

describe('moods', () => {
  it('picks sky away from home, underground when deep, home otherwise', () => {
    expect(moodFor(true, false)).toBe('home');
    expect(moodFor(true, true)).toBe('underground');
    expect(moodFor(false, false)).toBe('sky');
  });

  it('fades the old mood out and the new one in over about two seconds', () => {
    run(5);
    const old = lastChain()[1];
    const t = ctx.currentTime;
    state = { ...calm(), mood: 'underground' };
    music.update(state);
    expect(FADE_S).toBe(2);
    expect(old.gain.target).toBeCloseTo(0, 2);
    expect(old.gain.events.at(-1)!.t).toBeCloseTo(t + FADE_S);
    for (const o of ctx.oscs.filter(o => chain(o)[1] === old && !o.done)) expect(o.stopAt).toBeLessThanOrEqual(t + FADE_S + 0.05);
    run(3);
    const fresh = lastChain()[1];
    expect(fresh).not.toBe(old);
    expect(fresh.gain.events[0].v).toBeLessThan(0.01);
    expect(fresh.gain.events[1]).toMatchObject({ v: 1 });
    expect(old.disconnected).toBe(true);
  });

  it('stays within the oscillator limit when the mood flaps', () => {
    for (let i = 0; i < 200; i++) {
      state = { ...calm(), mood: (['home', 'underground', 'sky'] as const)[i % 3] };
      run(0.3);
    }
    expect(maxAlive).toBeLessThanOrEqual(MAX_ALIVE);
  });
});

describe('stopping and cleaning up', () => {
  it('stops at once when the page is hidden and comes back on return', () => {
    run(5);
    music.setHidden(true);
    expect(ctx.disconnected).toBe(ctx.created);
    expect(vi.getTimerCount()).toBe(0);
    const n = ctx.oscs.length;
    run(20);
    expect(ctx.oscs.length).toBe(n);
    music.setHidden(false);
    run(3);
    expect(ctx.oscs.length).toBeGreaterThan(n);
  });

  it('fades out for the break bubble, then has nothing left', () => {
    run(5);
    state = { ...calm(), silent: true };
    music.update(state);
    expect(vi.getTimerCount()).toBe(0);
    run(1);
    expect(ctx.disconnected).toBe(ctx.created);
  });

  it('cleans up at once when the context is not running (its clock is frozen)', () => {
    run(5);
    ctx.state = 'suspended';
    state = { ...calm(), silent: true };
    music.update(state);
    expect(ctx.disconnected).toBe(ctx.created);
  });

  it('every node created is disconnected after dispose, and nothing starts again', () => {
    run(30);
    state = { ...calm(), mood: 'sky' };
    run(1);
    music.dispose();
    ctx.currentTime += 3;
    ctx.flush();
    expect(ctx.disconnected).toBe(ctx.created);
    expect(vi.getTimerCount()).toBe(0);
    const n = ctx.created;
    run(5);
    expect(ctx.created).toBe(n);
  });

  it('does not blast a backlog after the timer was held up', () => {
    run(5);
    const n = ctx.oscs.length;
    ctx.currentTime += 40;
    vi.advanceTimersByTime(500);
    const added = ctx.oscs.slice(n);
    expect(added.length).toBeLessThanOrEqual(5);
    for (const o of added) expect(o.startAt).toBeGreaterThanOrEqual(ctx.currentTime - 0.1);
  });

  it('follows the page: hidden stops it, visible resumes, and the listeners go with the signal', () => {
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const win = new EventTarget();
    const life = new AbortController();
    music.watchPage(doc as unknown as Document, win as unknown as Window, life.signal);
    run(3);
    win.dispatchEvent(new Event('pagehide'));
    expect(vi.getTimerCount()).toBe(0);
    win.dispatchEvent(new Event('pageshow'));
    run(1);
    expect(vi.getTimerCount()).toBe(1);
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a broken or missing AudioContext is simply silent', () => {
    music.dispose();
    music = new Music({ setting: 'quiet', audio: () => null });
    expect(() => run(3)).not.toThrow();
    music = new Music({ setting: 'quiet', audio: () => { throw new Error('no audio'); } });
    expect(() => run(3)).not.toThrow();
  });
});
