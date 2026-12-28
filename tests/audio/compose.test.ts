import { describe, expect, it } from 'vitest';
import { Composer, MOODS, MOOD_NAMES, BEATS_PER_BAR, MAX_NOTES_PER_BAR, type Note } from '../../src/audio/compose';

const bars = (mood: (typeof MOOD_NAMES)[number], seed: number, n: number): Note[][] => {
  const c = new Composer(mood, seed);
  return Array.from({ length: n }, () => c.nextBar());
};
const PENTATONIC = [0, 2, 4, 7, 9];
const overlap = (a: Note, b: Note) => a.beat < b.beat + b.beats - 1e-9 && b.beat < a.beat + a.beats - 1e-9;

describe('composing', () => {
  it('is repeatable for a seed and differs between seeds', () => {
    expect(bars('home', 7, 32)).toEqual(bars('home', 7, 32));
    expect(bars('home', 7, 32)).not.toEqual(bars('home', 8, 32));
  });

  it('has three moods, slow and warm: 60 to 80 bpm, no low notes', () => {
    expect([...MOOD_NAMES]).toEqual(['home', 'underground', 'sky']);
    for (const name of MOOD_NAMES) {
      const m = MOODS[name];
      expect(m.bpm).toBeGreaterThanOrEqual(60);
      expect(m.bpm).toBeLessThanOrEqual(80);
      expect(m.padRange[0]).toBeGreaterThanOrEqual(57); // A3 (220 Hz): no rumble, no drone
    }
    expect(MOODS.underground.bpm).toBeLessThan(MOODS.home.bpm);
    expect(MOODS.sky.melodyRange[0]).toBeGreaterThan(MOODS.home.melodyRange[0]);
  });

  for (const name of MOOD_NAMES) {
    it(`${name}: in range, in its major pentatonic key, never clashing, bounded, inside the bar`, () => {
      const m = MOODS[name];
      for (let seed = 1; seed <= 40; seed++) {
        for (const bar of bars(name, seed, 40)) {
          expect(bar.length).toBeLessThanOrEqual(MAX_NOTES_PER_BAR);
          for (const n of bar) {
            const [lo, hi] = n.part === 'pad' ? m.padRange : m.melodyRange;
            expect(n.midi).toBeGreaterThanOrEqual(lo);
            expect(n.midi).toBeLessThanOrEqual(hi);
            expect(PENTATONIC).toContain((n.midi - m.root) % 12 < 0 ? (n.midi - m.root) % 12 + 12 : (n.midi - m.root) % 12);
            expect(n.beat).toBeGreaterThanOrEqual(0);
            expect(n.beats).toBeGreaterThan(0);
            expect(n.beat + n.beats).toBeLessThanOrEqual(BEATS_PER_BAR + 1e-9);
          }
          for (let i = 0; i < bar.length; i++) {
            for (let j = i + 1; j < bar.length; j++) {
              if (overlap(bar[i], bar[j])) expect(Math.abs(bar[i].midi - bar[j].midi)).toBeGreaterThanOrEqual(3);
            }
          }
          // never a minor chord: no pad holds the sixth and the tonic without the fifth of a major chord under it
          const pad = new Set(bar.filter(n => n.part === 'pad').map(n => ((n.midi - m.root) % 12 + 12) % 12));
          expect(pad.has(9) && pad.has(4)).toBe(false);
          expect(pad.has(9) && pad.has(0)).toBe(false);
        }
      }
    });

    it(`${name}: is sparse, but not silent; each four-bar phrase ends on a home note`, () => {
      const m = MOODS[name];
      const all = bars(name, 3, 64);
      const notes = all.flat().length;
      expect(notes / 64).toBeGreaterThan(1);
      expect(notes / 64).toBeLessThan(5);
      for (let i = 3; i < 64; i += 4) {
        const last = all[i].filter(n => n.part === 'pluck').at(-1)!;
        expect([0, 4]).toContain(((last.midi - m.root) % 12 + 12) % 12);
      }
    });
  }
});
