import { SPELL_WORDS, WORD_QUESTIONS, type Picture, type WordOption } from '../content/wizardWords.ts';

/** Orlo’s seeded puzzle generators. Sessions handle hints and completion. */

export const SHAPES = ['circle', 'square', 'triangle', 'star'] as const;
export const COLOURS = ['red', 'blue', 'yellow', 'green'] as const;
export const THINGS = ['apple', 'carrot', 'potato', 'wheat', 'egg'] as const;

export type Shape = typeof SHAPES[number];
export type Colour = typeof COLOURS[number];
export interface Sym { shape: Shape; colour: Colour }
export type Thing = typeof THINGS[number];
export type MatchMode = 'colour' | 'shape' | 'both' | 'outline';

export type ClassicPuzzle =
  | { kind: 'count'; level: number; wants: Array<{ thing: Thing; n: number }>; shelf: Thing[] }
  | { kind: 'pattern'; level: number; seq: Sym[]; options: Sym[]; answer: number }
  | { kind: 'match'; level: number; mode: MatchMode; target: Sym; options: Sym[]; answer: number };
export type PuzzleTrack = 'everyday' | 'star';
export type NumberKind = 'sum' | 'skip' | 'double' | 'half' | 'groups' | 'missing';
export type WordKind = keyof typeof WORD_QUESTIONS;

export interface NumberPuzzle {
  kind: NumberKind;
  level: number;
  display: string;
  speech: (string | number)[];
  options: number[];
  answer: number;
  counters?: { first: number; second: number; subtract: boolean };
  groups?: { count: number; size: number };
}

export interface WordPuzzle {
  kind: WordKind;
  level: number;
  display: string;
  speech: string[];
  picture?: Picture;
  options: WordOption[];
  answer: number;
}

export interface SpellPuzzle {
  kind: 'spell';
  level: number;
  word: string;
  picture?: Picture;
  options: string[];
}

export type Puzzle = ClassicPuzzle | NumberPuzzle | WordPuzzle | SpellPuzzle;
export type PuzzleKind = Puzzle['kind'];
type ClassicKind = ClassicPuzzle['kind'];

export const MAX_LEVEL = 9;
/** Clean solves (at most two wrong picks, no help) needed for each step up the ladder. */
export const CLEAN_PER_LEVEL = 3;

/** The puzzle level for a count of clean solves: min(9, floor(clean / 3)). Safe for any number. */
export function levelFor(clean: number): number {
  if (typeof clean !== 'number' || Number.isNaN(clean) || clean <= 0) return 0;
  return Math.min(MAX_LEVEL, Math.floor(clean / CLEAN_PER_LEVEL));
}

export const sameSym = (a: Sym, b: Sym): boolean => a.shape === b.shape && a.colour === b.colour;

/** A level from anything: whole, 0..MAX_LEVEL, NaN becomes 0. */
function clampLevel(level: number): number {
  if (typeof level !== 'number' || Number.isNaN(level)) return 0;
  return Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
}

// ---- small helpers over a seeded source of numbers in [0, 1) ----

type Rng = () => number;

function unit(rng: Rng): number {
  const r = rng();
  return r >= 0 && r < 1 ? r : 0; // a bad source can never push an index out of range
}

function int(rng: Rng, lo: number, hi: number): number {
  return lo + Math.floor(unit(rng) * (hi - lo + 1));
}

function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(unit(rng) * items.length)]!;
}

function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(unit(rng) * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** `n` distinct values from `items`, in random order. */
function some<T>(rng: Rng, items: readonly T[], n: number): T[] {
  return shuffle(rng, items).slice(0, n);
}

/** Puts the answer among the distractors at a random place. */
function deal(rng: Rng, answer: Sym, distractors: Sym[]): { options: Sym[]; answer: number } {
  const options = shuffle(rng, [answer, ...distractors]);
  return { options, answer: options.findIndex(o => sameSym(o, answer)) };
}

/** `n` symbols that all differ from each other in both shape and colour. */
function distinctSyms(rng: Rng, n: number): Sym[] {
  const shapes = some(rng, SHAPES, n);
  const colours = some(rng, COLOURS, n);
  return shapes.map((shape, i) => ({ shape, colour: colours[i]! }));
}

// ---- counting ----

interface CountRule { kinds: 1 | 2; lo: number; hi: number; total?: number }

const COUNT_LADDER: readonly CountRule[] = [
  { kinds: 1, lo: 1, hi: 3 },
  { kinds: 1, lo: 1, hi: 5 },
  { kinds: 1, lo: 1, hi: 8 },
  { kinds: 2, lo: 1, hi: 3 },
  { kinds: 2, lo: 1, hi: 5 },
  { kinds: 2, lo: 1, hi: 8 },
  { kinds: 1, lo: 5, hi: 12 },
  { kinds: 2, lo: 3, hi: 10, total: 12 },
  { kinds: 1, lo: 8, hi: 20 },
  { kinds: 2, lo: 5, hi: 14, total: 20 },
];

function makeCount(level: number, rng: Rng): ClassicPuzzle {
  const rule = COUNT_LADDER[level]!;
  const total = Math.min(20, rule.total ?? 20);
  const things = some(rng, THINGS, rule.kinds);
  const wants: Array<{ thing: Thing; n: number }> = [];
  if (rule.kinds === 1) {
    wants.push({ thing: things[0]!, n: int(rng, rule.lo, Math.min(rule.hi, total)) });
  } else {
    const first = int(rng, rule.lo, Math.min(rule.hi, total - rule.lo));
    const second = int(rng, rule.lo, Math.min(rule.hi, total - first));
    wants.push({ thing: things[0]!, n: first }, { thing: things[1]! , n: second });
  }
  const others = THINGS.filter(t => !things.includes(t));
  const extra = some(rng, others, int(rng, 1, 2));
  return { kind: 'count', level, wants, shelf: shuffle(rng, [...things, ...extra]) };
}

// ---- patterns ("what comes next?") ----

function makePattern(level: number, rng: Rng): ClassicPuzzle {
  const optionCount = level <= 5 ? 3 : 4;
  let seq: Sym[];
  let next: Sym;
  let distractors: Sym[];

  if (level === 0 || level === 1) {
    // ABAB: first colour only (same shape), then shape only (same colour).
    if (level === 0) {
      const shape = pick(rng, SHAPES);
      const [a, b, c] = some(rng, COLOURS, 3).map(colour => ({ shape, colour }));
      seq = [a!, b!, a!, b!, a!]; next = b!; distractors = [a!, c!];
    } else {
      const colour = pick(rng, COLOURS);
      const [a, b, c] = some(rng, SHAPES, 3).map(shape => ({ shape, colour }));
      seq = [a!, b!, a!, b!, a!]; next = b!; distractors = [a!, c!];
    }
  } else if (level === 8) {
    // Colour and shape cycle together: colours every 2, shapes every 3.
    const [c0, c1] = some(rng, COLOURS, 2) as [Colour, Colour];
    const [s0, s1, s2] = some(rng, SHAPES, 3) as [Shape, Shape, Shape];
    const cs = [c0, c1];
    const ss = [s0, s1, s2];
    seq = [0, 1, 2, 3, 4].map(i => ({ colour: cs[i % 2]!, shape: ss[i % 3]! }));
    next = { colour: c1, shape: s2 };
    const lookAlikes: Sym[] = [{ colour: c0, shape: s2 }, { colour: c1, shape: s0 }, { colour: c1, shape: s1 }];
    distractors = some(rng, lookAlikes, optionCount - 1);
  } else {
    // Every element differs from the others in both shape and colour, so colour is never the only clue.
    const shapeOf: Record<number, { n: number; seq: number[]; next: number }> = {
      2: { n: 2, seq: [0, 0, 1, 0, 0], next: 1 },       // AAB
      3: { n: 3, seq: [0, 1, 2, 0, 1], next: 2 },       // ABC
      4: { n: 2, seq: [0, 1, 1, 0, 1], next: 1 },       // ABB
      5: { n: 2, seq: [0, 0, 1, 1, 0], next: 0 },       // AABB
      6: { n: 3, seq: [0, 1, 2, 0, 1], next: 2 },       // ABCABC
      7: { n: 2, seq: [0, 1, 1, 0, 0], next: 0 },       // growing: A, BB, AAA, BBBB
      9: { n: 4, seq: [0, 1, 2, 3, 0], next: 1 },       // ABCD
    };
    const plan = shapeOf[level]!;
    const els = distinctSyms(rng, plan.n);
    seq = plan.seq.map(i => els[i]!);
    next = els[plan.next]!;
    distractors = els.filter((_, i) => i !== plan.next);
    if (distractors.length > optionCount - 1) distractors = some(rng, distractors, optionCount - 1);
    // Fill up with symbols whose shape differs from the answer's (and from each other's picks).
    const spare: Sym[] = [];
    for (const shape of SHAPES) {
      for (const colour of COLOURS) {
        const s = { shape, colour };
        if (shape !== next.shape && !distractors.some(d => sameSym(d, s))) spare.push(s);
      }
    }
    distractors = [...distractors, ...some(rng, spare, optionCount - 1 - distractors.length)];
  }

  return { kind: 'pattern', level, seq, ...deal(rng, next, distractors) };
}

// ---- matching ----

function matchMode(level: number): MatchMode {
  if (level === 0) return 'colour';
  if (level === 1) return 'shape';
  if (level <= 3) return 'both';
  return 'outline';
}

function makeMatch(level: number, rng: Rng): ClassicPuzzle {
  const mode = matchMode(level);
  const target: Sym = { shape: pick(rng, SHAPES), colour: pick(rng, COLOURS) };
  const otherColours = COLOURS.filter(c => c !== target.colour);
  const otherShapes = SHAPES.filter(s => s !== target.shape);
  let distractors: Sym[];

  if (mode === 'colour') {
    distractors = some(rng, otherColours, 2).map(colour => ({ shape: target.shape, colour }));
  } else if (mode === 'shape') {
    distractors = some(rng, otherShapes, 2).map(shape => ({ shape, colour: target.colour }));
  } else if (mode === 'both') {
    const sameShape: Sym = { shape: target.shape, colour: pick(rng, otherColours) };
    const sameColour: Sym = { shape: pick(rng, otherShapes), colour: target.colour };
    const neither: Sym = { shape: pick(rng, otherShapes), colour: pick(rng, otherColours) };
    distractors = level === 2 ? [pick(rng, [sameShape, sameColour]), neither] : [sameShape, sameColour, neither];
  } else {
    // A grey outline is matched to the coloured shape: every other card has a different shape.
    const n = level <= 5 ? 2 : 3;
    distractors = some(rng, otherShapes, n).map(shape => ({ shape, colour: pick(rng, COLOURS) }));
  }

  return { kind: 'match', level, mode, target, ...deal(rng, target, distractors) };
}

// ---- choosing the next puzzle ----

const MAKERS: Record<ClassicKind, (level: number, rng: Rng) => ClassicPuzzle> = {
  count: makeCount,
  pattern: makePattern,
  match: makeMatch,
};

/** The kind mix: L0 and L1 count 50%, match 30%, pattern 20%; from L2 equal thirds. */
function weights(level: number): Array<[ClassicKind, number]> {
  return level <= 1
    ? [['count', 0.5], ['match', 0.3], ['pattern', 0.2]]
    : [['count', 1 / 3], ['match', 1 / 3], ['pattern', 1 / 3]];
}

function chooseKind(level: number, rng: Rng, banned: ClassicKind | null): ClassicKind {
  const w = weights(level).filter(([k]) => k !== banned);
  const sum = w.reduce((s, [, x]) => s + x, 0);
  let r = unit(rng) * sum;
  for (const [k, x] of w) {
    if (r < x) return k;
    r -= x;
  }
  return w[w.length - 1]![0];
}

const samePuzzle = (a: Puzzle, b: Puzzle | undefined): boolean => b !== undefined && JSON.stringify(a) === JSON.stringify(b);

/**
 * A new puzzle for `level` (clamped to 0..9). Never exactly the same as `last`, and never the same
 * kind three times in a row when the caller also passes the one before (`beforeLast`).
 */
export function makePuzzle(level: number, rng: Rng, last?: ClassicPuzzle, beforeLast?: ClassicPuzzle): ClassicPuzzle {
  const lv = clampLevel(level);
  const banned = last && beforeLast && last.kind === beforeLast.kind ? last.kind : null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const p = MAKERS[chooseKind(lv, rng, banned)](lv, rng);
    if (!samePuzzle(p, last)) return p;
  }
  // A different kind is always a different puzzle (and never makes three in a row).
  const kind = (['count', 'match', 'pattern'] as const).find(k => k !== last!.kind)!;
  return MAKERS[kind](lv, rng);
}

/** What the wizard must say aloud for a puzzle (the voice parts): counting digits and things only. */
export function describe(p: Puzzle): { digits: number[]; things: Thing[] } {
  if (p.kind !== 'count') return { digits: [], things: [] };
  return { digits: p.wants.map(w => w.n), things: p.wants.map(w => w.thing) };
}

const TRACK_GAMES = {
  everyday: ['count', 'pattern', 'match', 'sum', 'skip', 'phonics', 'common', 'picture'],
  star: ['sum', 'double', 'half', 'groups', 'missing', 'vowel', 'spell', 'sentence'],
} as const satisfies Record<PuzzleTrack, readonly PuzzleKind[]>;

function numberPuzzle(
  kind: NumberKind, level: number, rng: Rng, display: string, speech: NumberPuzzle['speech'], result: number, max: number,
): NumberPuzzle {
  const nearby = [-2, -1, 1, 2, 3].map(offset => result + offset).filter(n => n >= 0 && n <= max);
  const options = shuffle(rng, [result, ...some(rng, nearby, 2)]);
  return { kind, level, display, speech, options, answer: options.indexOf(result) };
}

function trackMath(kind: NumberKind, track: PuzzleTrack, level: number, rng: Rng): NumberPuzzle {
  const max = track === 'star' ? Math.min(100, 25 + level * 9) : Math.min(20, 5 + level * 2);
  const step = () => pick(rng, [2, 5, 10] as const);
  const question = (display: string, speech: NumberPuzzle['speech'], result: number, cap = 100) =>
    numberPuzzle(kind, level, rng, display, speech, result, cap);
  if (kind === 'skip') {
    const by = step();
    const start = int(rng, 0, Math.min(level, 7)) * by;
    const terms = [start, start + by, start + by * 2];
    return question(`${terms.join(', ')}, ?`, [`Count on in ${{ 2: 'twos', 5: 'fives', 10: 'tens' }[by]}.`, ...terms, 'What comes next?'], start + by * 3);
  }
  if (kind === 'groups') {
    const size = step();
    const count = int(rng, 1, 3 + level);
    return { ...question(`${count} × ${size} = ?`, ['How many altogether in', count, 'groups of', size], count * size, 120),
      groups: { count, size } };
  }
  if (kind === 'double' || kind === 'half') {
    const n = int(rng, 2, Math.floor(max / 2));
    return kind === 'double'
      ? question(`Double ${n}`, ['What is double', n], 2 * n)
      : question(`Half of ${2 * n}`, ['What is half of', 2 * n], n);
  }
  const subtract = unit(rng) < 0.5;
  const first = int(rng, track === 'star' ? 10 : 2, subtract ? max : max - 1);
  const second = int(rng, 1, subtract ? first : max - first);
  const result = subtract ? first - second : first + second;
  const sign = subtract ? '−' : '+';
  const op = subtract ? 'take away' : 'plus';
  if (kind === 'missing') {
    return level >= 4 && unit(rng) < 0.5
      ? question(`□ ${sign} ${second} = ${result}`, ['What number is missing?', 'blank', op, second, 'equals', result], first)
      : question(`${first} ${sign} □ = ${result}`, ['What number is missing?', first, op, 'blank', 'equals', result], second);
  }
  const sum = question(`${first} ${sign} ${second} = ?`, ['What is', first, op, second], result, track === 'star' ? 100 : 20);
  if (track === 'everyday') sum.counters = { first, second, subtract };
  return sum;
}

function makeTrackGame(kind: PuzzleKind, track: PuzzleTrack, level: number, rng: Rng): Puzzle {
  switch (kind) {
    case 'count':
    case 'pattern':
    case 'match':
      return MAKERS[kind](level, rng);
    case 'sum':
    case 'skip':
    case 'double':
    case 'half':
    case 'groups':
    case 'missing':
      return trackMath(kind, track, level, rng);
    case 'spell': {
      const picture = pick(rng, SPELL_WORDS.slice(0, 3 + level));
      const letters = [...picture.label];
      if (level >= 5) letters.push(pick(rng, [...'bdfkmnprst'].filter(c => !letters.includes(c))));
      return { kind, level, word: picture.label, picture, options: shuffle(rng, letters) };
    }
    default: {
      const { choices, ...prompt } = pick(rng, WORD_QUESTIONS[kind].slice(0, 3 + level));
      const options = shuffle(rng, choices);
      return { kind, level, ...prompt, options, answer: options.indexOf(choices[0]) };
    }
  }
}

/** Each track has its own recent questions and level. */
export function makeTrackPuzzle(track: PuzzleTrack, level: number, rng: Rng, last?: Puzzle, beforeLast?: Puzzle): Puzzle {
  const lv = clampLevel(level);
  const kinds = TRACK_GAMES[track].filter(kind => kind !== last?.kind || kind !== beforeLast?.kind);
  for (let i = 0; i < 8; i++) {
    const p = makeTrackGame(pick(rng, kinds), track, lv, rng);
    if (!samePuzzle(p, last)) return p;
  }
  return makeTrackGame(kinds.find(kind => kind !== last?.kind)!, track, lv, rng);
}
