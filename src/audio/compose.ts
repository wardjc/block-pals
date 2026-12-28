import { mulberry32 } from '../core/rng';

/**
 * The background music's composer: pure and seeded, one bar at a time. Everything is major pentatonic
 * (no semitones, so nothing can sound sour), slow and sparse. Original: the notes come from a random
 * walk, not from any existing tune.
 */
export const MOOD_NAMES = ['home', 'underground', 'sky'] as const;
export type Mood = (typeof MOOD_NAMES)[number];
export const BEATS_PER_BAR = 4;
export const MAX_NOTES_PER_BAR = 6;
/** Bars in a phrase; its last bar comes to rest on a home note. */
export const PHRASE_BARS = 4;

export interface Note {
  /** Start, in beats from the start of the bar. */
  beat: number;
  /** Length in beats; a note never runs past its bar. */
  beats: number;
  midi: number;
  part: 'pad' | 'pluck';
}

export interface MoodStyle {
  bpm: number;
  /** MIDI note of the key's tonic (any octave). */
  root: number;
  padRange: readonly [number, number];
  /** Kept above the pads so the tune and the chord never rub. */
  melodyRange: readonly [number, number];
  /** Soft open chords (major thirds, fourths and fifths only: never a minor chord). */
  chords: readonly (readonly number[])[];
  /** Beats on which a bar of tune may start its notes. */
  rhythms: readonly (readonly number[])[];
  wave: OscillatorType;
  /** Longest a plucked note rings, in beats. */
  ring: number;
}

export const MOODS: Record<Mood, MoodStyle> = {
  // C major pentatonic: warm and unhurried.
  home: {
    bpm: 72, root: 60, padRange: [60, 69], melodyRange: [72, 84], wave: 'triangle', ring: 2,
    chords: [[60, 64, 67], [60, 67], [62, 67], [60, 64]],
    rhythms: [[0, 1, 2], [0, 2, 3], [0, 1.5, 2], [0, 2], [1]],
  },
  // F major pentatonic: hushed and cosy. Slower and fewer notes, nothing low.
  underground: {
    bpm: 62, root: 65, padRange: [57, 69], melodyRange: [72, 81], wave: 'sine', ring: 2.5,
    chords: [[60, 65, 69], [57, 65], [60, 65], [65, 69]],
    rhythms: [[0, 2], [0], [1, 3], [0, 2.5]],
  },
  // G major pentatonic, higher up: airy.
  sky: {
    bpm: 78, root: 67, padRange: [62, 74], melodyRange: [79, 88], wave: 'sine', ring: 3,
    chords: [[67, 71, 74], [67, 74], [62, 69], [67, 71]],
    rhythms: [[0, 1.5, 3], [0.5, 2], [0, 1, 2.5], [1]],
  },
};

const PENTATONIC = [0, 2, 4, 7, 9];
const pitchClass = (midi: number, root: number): number => ((midi - root) % 12 + 12) % 12;

export class Composer {
  private readonly random: () => number;
  private readonly style: MoodStyle;
  /** Every tune note available, low to high. */
  private readonly scale: number[] = [];
  private at: number;
  private bar = 0;
  private rhythm: readonly number[];

  constructor(mood: Mood, seed: number) {
    this.style = MOODS[mood];
    this.random = mulberry32(seed);
    const [lo, hi] = this.style.melodyRange;
    for (let m = lo; m <= hi; m++) if (PENTATONIC.includes(pitchClass(m, this.style.root))) this.scale.push(m);
    this.at = Math.floor(this.scale.length / 2);
    this.rhythm = this.style.rhythms[0];
  }

  /** True when the next bar begins a new phrase. */
  get atPhraseStart(): boolean { return this.bar % PHRASE_BARS === 0; }

  private pick<T>(list: readonly T[]): T { return list[Math.floor(this.random() * list.length)]; }

  nextBar(): Note[] {
    const inPhrase = this.bar % PHRASE_BARS;
    this.bar++;
    const notes: Note[] = [];
    // A pad on the first and third bar of a phrase (sometimes the last too), with air in between.
    if (inPhrase === 0 || inPhrase === 2 || (inPhrase === 3 && this.random() < 0.5)) {
      for (const midi of this.pick(this.style.chords)) notes.push({ beat: 0, beats: 3.5, midi, part: 'pad' });
    }
    if (inPhrase === 0) this.rhythm = this.pick(this.style.rhythms); // one little rhythm per phrase
    if (inPhrase === PHRASE_BARS - 1) {
      // Come to rest on the tonic or the third, one long note.
      this.at = this.nearest(pc => pc === 0 || pc === 4);
      notes.push({ beat: 0, beats: this.style.ring, midi: this.scale[this.at], part: 'pluck' });
      return notes;
    }
    // The middle bars of a phrase may take a breath.
    if (inPhrase > 0 && this.random() < 0.2) return notes;
    this.rhythm.forEach((beat, i) => {
      const next = this.rhythm[i + 1] ?? BEATS_PER_BAR;
      this.step();
      notes.push({ beat, beats: Math.min(this.style.ring, next - beat), midi: this.scale[this.at], part: 'pluck' });
    });
    return notes;
  }

  /** Mostly to a neighbouring note, sometimes a small leap; turns back at the ends. */
  private step(): void {
    const size = this.pick([-2, -1, -1, 0, 1, 1, 2]);
    let to = this.at + size;
    if (to < 0 || to >= this.scale.length) to = this.at - size;
    this.at = to;
  }

  private nearest(wanted: (pc: number) => boolean): number {
    for (let d = 0; d < this.scale.length; d++) {
      for (const i of [this.at - d, this.at + d]) {
        if (this.scale[i] !== undefined && wanted(pitchClass(this.scale[i], this.style.root))) return i;
      }
    }
    return this.at;
  }
}
