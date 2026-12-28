import { BEATS_PER_BAR, Composer, MOODS, type Mood, type Note } from './compose';
import type { MusicSetting } from './musicSetting';
import { LoopScheduler } from './sfx';

/**
 * Gentle background music, made with Web Audio on the shared context. Each note is one oscillator and
 * one envelope, routed: note -> mood section (cross-fades) -> duck (under speech) -> level (the setting)
 * -> the game's master gain and limiter. Notes are scheduled a short way ahead from one timer; the only
 * per-frame work is update()'s few comparisons.
 */
export const LEVELS: Record<MusicSetting, number> = { off: 0, quiet: 0.2, normal: 0.4 };
/** How far the music drops while anyone is speaking. */
export const DUCK_LEVEL = 0.2;
export const FADE_S = 2;
export const MAX_ALIVE = 12;
const TICK_MS = 400;
const LOOKAHEAD_S = 1.2;
const DUCK_S = 0.08;
const DUCK_HOLD_S = 0.7;
const DUCK_RELEASE_S = 0.8;
/** The quick fade when the music must go quiet (break bubble, picker, Off). */
const STOP_S = 0.3;
const PAD_PEAK = 0.16;
const PLUCK_PEAK = 0.3;

export const moodFor = (atHome: boolean, deep: boolean): Mood => (!atHome ? 'sky' : deep ? 'underground' : 'home');

export interface MusicState {
  mood: Mood;
  speaking: boolean;
  /** Audio still locked, loading picture, character picker or break bubble. */
  silent: boolean;
}

export interface MusicDeps {
  setting: MusicSetting;
  /** The shared context and its master gain (sfx.audioOut). Only asked once music may sound. */
  audio: () => { ctx: AudioContext; out: AudioNode } | null;
  seed?: number;
}

interface Voice { osc: OscillatorNode; env: GainNode; start: number; section: Section }
interface Section {
  mood: Mood;
  composer: Composer;
  gain: GainNode;
  chain: Chain;
  /** Start of the bar being scheduled, and its notes still to come (earliest first). */
  barStart: number;
  pending: Note[];
  retired: boolean;
}
interface Chain { ctx: AudioContext; duck: GainNode; level: GainNode; sections: Set<Section> }

export class Music {
  private setting: MusicSetting;
  private state: MusicState = { mood: 'home', speaking: false, silent: true };
  private hidden = false;
  private disposed = false;
  private chain: Chain | null = null;
  private section: Section | null = null;
  private readonly voices = new Set<Voice>();
  private readonly timer = new LoopScheduler(() => this.tick(), TICK_MS);
  /** null until music first sounds, so it always begins with a tune, not a rest. */
  private phase: 'play' | 'rest' | null = null;
  private phaseEnd = 0;
  private ducked = false;
  private count: number;

  constructor(private readonly deps: MusicDeps) {
    this.setting = deps.setting;
    this.count = deps.seed ?? Math.floor(Math.random() * 0x7fffffff);
  }

  /** Called every frame: cheap unless something changed. */
  update(next: MusicState): void {
    const was = this.state;
    this.state = next;
    try {
      this.sync();
      if (!this.chain) return;
      if (next.speaking !== this.ducked) this.duck(next.speaking);
      if (next.mood !== was.mood && this.section && this.section.mood !== next.mood) {
        this.retire(this.section, FADE_S);
        this.section = null;
        this.tick();
      }
    } catch { /* sound is optional */ }
  }

  setSetting(s: MusicSetting): void {
    this.setting = s;
    try {
      this.sync();
      if (this.chain) this.ramp(this.chain.level.gain, this.chain.ctx.currentTime, LEVELS[s], 0.2);
    } catch { /* sound is optional */ }
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    try { this.sync(); } catch { /* sound is optional */ }
  }

  /** Stops while the page is hidden or being put away; resumes on return. */
  watchPage(doc: Document, win: Window, signal?: AbortSignal): void {
    const follow = (): void => this.setHidden(doc.visibilityState === 'hidden');
    doc.addEventListener('visibilitychange', follow, { signal });
    win.addEventListener('pagehide', () => this.setHidden(true), { signal });
    win.addEventListener('pageshow', follow, { signal });
    follow();
  }

  dispose(): void {
    this.disposed = true;
    this.stop(0);
  }

  /** For ?debug checks. */
  status(): { setting: MusicSetting; mood: Mood; running: boolean; phase: 'play' | 'rest' | null; alive: number; ducked: boolean } {
    return { setting: this.setting, mood: this.state.mood, running: !!this.chain, phase: this.phase, alive: this.voices.size, ducked: this.ducked };
  }

  private sync(): void {
    const wanted = !this.disposed && !this.hidden && !this.state.silent && this.setting !== 'off';
    if (wanted && !this.chain) this.start();
    else if (!wanted && this.chain) this.stop(this.hidden ? 0 : STOP_S);
    else if (!wanted && this.hidden) this.drop(); // hidden during a fade out: finish it now
  }

  private start(): void {
    const a = this.deps.audio();
    if (!a) return;
    const { ctx, out } = a;
    const level = ctx.createGain();
    const duck = ctx.createGain();
    level.gain.value = LEVELS[this.setting];
    this.ducked = this.state.speaking;
    duck.gain.value = this.ducked ? DUCK_LEVEL : 1;
    duck.connect(level);
    level.connect(out);
    this.chain = { ctx, duck, level, sections: new Set() };
    this.timer.start(); // ticks at once
  }

  private stop(fade: number): void {
    this.timer.stop();
    // A tune cut short starts again; a rest carries on being a rest.
    if (this.phase === 'play') this.phase = null;
    this.section = null;
    const chain = this.chain;
    this.chain = null;
    if (chain) for (const s of [...chain.sections]) this.retire(s, fade);
    if (fade === 0) this.drop();
  }

  /** Cuts every note still sounding and disconnects it now. */
  private drop(): void {
    for (const v of [...this.voices]) this.cut(v);
  }

  private tick(): void {
    const chain = this.chain;
    if (!chain) return;
    const now = chain.ctx.currentTime;
    if (this.phase === null) this.begin('play', now);
    else if (this.phase === 'rest' && now >= this.phaseEnd) this.begin('play', now);
    if (this.phase === 'rest') return;
    const section = this.section ?? this.newSection(chain, now);
    const barS = (BEATS_PER_BAR * 60) / MOODS[section.mood].bpm;
    const beatS = barS / BEATS_PER_BAR;
    // Held up (a throttled or stalled timer): pick up from here rather than play what was missed.
    if (section.barStart + barS < now) { section.barStart = now + 0.1 - barS; section.pending = []; }
    for (;;) {
      const next = section.pending[0];
      if (next) {
        const at = section.barStart + next.beat * beatS;
        if (at >= now + LOOKAHEAD_S) return;
        section.pending.shift();
        if (at >= now - 0.05) this.note(section, next, at, next.beats * beatS);
        continue;
      }
      if (section.barStart + barS >= now + LOOKAHEAD_S) return;
      // Time for a rest: let the phrase finish first, so the tune comes to an end.
      if (now >= this.phaseEnd && section.composer.atPhraseStart) {
        this.begin('rest', now);
        section.retired = true; // its last notes ring out, then it is disconnected
        this.section = null;
        this.tidy(section);
        return;
      }
      section.barStart += barS;
      section.pending = section.composer.nextBar().sort((a, b) => a.beat - b.beat);
    }
  }

  /** A minute or two of music (the last phrase runs on a few seconds), then a minute or more of quiet. */
  private begin(phase: 'play' | 'rest', now: number): void {
    const r = Math.random();
    this.phase = phase;
    this.phaseEnd = now + (phase === 'play' ? 60 + r * 45 : 65 + r * 45);
  }

  private newSection(chain: Chain, now: number): Section {
    const mood = this.state.mood;
    const gain = chain.ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + FADE_S);
    gain.connect(chain.duck);
    const barS = (BEATS_PER_BAR * 60) / MOODS[mood].bpm;
    const section: Section = {
      mood, composer: new Composer(mood, this.count++), gain, chain,
      barStart: now + 0.1 - barS, pending: [], retired: false,
    };
    chain.sections.add(section);
    this.section = section;
    return section;
  }

  private note(section: Section, n: Note, at: number, dur: number): void {
    if (this.voices.size >= MAX_ALIVE) return;
    const { ctx } = section.chain;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const pad = n.part === 'pad';
    osc.type = pad ? 'sine' : MOODS[section.mood].wave;
    osc.frequency.setValueAtTime(440 * 2 ** ((n.midi - 69) / 12), at);
    env.gain.setValueAtTime(0.0001, at);
    if (pad) {
      // Swells in and melts away.
      env.gain.linearRampToValueAtTime(PAD_PEAK, at + dur * 0.35);
      env.gain.linearRampToValueAtTime(0.0001, at + dur);
    } else {
      env.gain.linearRampToValueAtTime(PLUCK_PEAK, at + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    }
    osc.connect(env);
    env.connect(section.gain);
    const voice: Voice = { osc, env, start: at, section };
    this.voices.add(voice);
    osc.onended = () => this.release(voice);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  /** Fades a mood out over `fade` seconds (0: at once) and lets its nodes go. */
  private retire(section: Section, fade: number): void {
    section.retired = true;
    section.pending = [];
    const { ctx } = section.chain;
    const now = ctx.currentTime;
    const running = ctx.state === 'running'; // a suspended clock never reaches the end of a fade
    if (fade > 0 && running) this.ramp(section.gain.gain, now, 0.0001, fade);
    for (const v of [...this.voices]) {
      if (v.section !== section) continue;
      if (fade === 0 || !running || v.start > now) this.cut(v);
      else v.osc.stop(now + fade);
    }
    this.tidy(section);
  }

  private cut(v: Voice): void {
    v.osc.onended = null;
    try { v.osc.stop(); } catch { /* already stopped */ }
    this.release(v);
  }

  private release(v: Voice): void {
    if (!this.voices.delete(v)) return;
    v.osc.disconnect();
    v.env.disconnect();
    this.tidy(v.section);
  }

  /** Disconnects a finished section, and the whole chain once the music is stopped and silent. */
  private tidy(section: Section): void {
    const chain = section.chain;
    if (!section.retired || !chain.sections.has(section)) return;
    for (const v of this.voices) if (v.section === section) return;
    chain.sections.delete(section);
    section.gain.disconnect();
    if (chain !== this.chain && chain.sections.size === 0) {
      chain.duck.disconnect();
      chain.level.disconnect();
    }
  }

  private duck(speaking: boolean): void {
    const chain = this.chain!;
    this.ducked = speaking;
    const now = chain.ctx.currentTime;
    if (speaking) this.ramp(chain.duck.gain, now, DUCK_LEVEL, DUCK_S);
    else {
      this.ramp(chain.duck.gain, now, DUCK_LEVEL, DUCK_HOLD_S); // a short gap between two lines does not pump
      chain.duck.gain.linearRampToValueAtTime(1, now + DUCK_HOLD_S + DUCK_RELEASE_S);
    }
  }

  private ramp(p: AudioParam, now: number, to: number, seconds: number): void {
    const from = p.value;
    p.cancelScheduledValues(now);
    p.setValueAtTime(from, now);
    p.linearRampToValueAtTime(to, now + seconds);
  }
}
