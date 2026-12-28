/**
 * Professor Fossil's seeded puzzle generators (the `dino` track). Each has exactly one right answer.
 * Level 0 is easy; each step up adds one idea or slightly bigger numbers.
 */
import {
  BALANCE_PARTS, CLOCK_ASK, COIN_PARTS, DINO_QUESTIONS, ORDER_ASK, ORDER_SENTENCES, SHARE_PARTS, STORY_THEMES,
} from '../content/dinoWords.ts';
import type { Picture, WordOption } from '../content/wizardWords.ts';
import { int, pick, shuffle, some, type Rng } from './draw.ts';

export const DINO_KINDS = ['story', 'share', 'balance', 'clock', 'coins', 'tale', 'order', 'opposite', 'riddle', 'tricky'] as const;
export type DinoKind = typeof DINO_KINDS[number];
export type DinoWordKind = keyof typeof DINO_QUESTIONS;

interface Asked { level: number; display: string }

export interface DinoSumPuzzle extends Asked {
  kind: 'story' | 'share' | 'balance';
  speech: (string | number)[];
  options: number[];
  answer: number;
  /** Story and share: the thing being counted. */
  picture?: Picture;
  story?: { n: number; sign: '' | '+' | '−' }[];
  share?: { total: number; between: number };
  /** The unknown is one more weight on the right. */
  balance?: { left: number[]; right: number[] };
}

/** `hour` 1..12, `minute` 0, 15, 30 or 45. */
export interface ClockTime { hour: number; minute: number }

export interface ClockPuzzle extends Asked {
  kind: 'clock';
  speech: string[];
  clock: ClockTime;
  times: ClockTime[];
  options: WordOption[];
  answer: number;
}

export interface CoinsPuzzle extends Asked {
  kind: 'coins';
  speech: (string | number)[];
  amount: number;
  /** The coins (in pence, largest first) on each answer card, in the same order as `options`. */
  coins: number[][];
  options: WordOption[];
  answer: number;
}

export interface DinoWordPuzzle extends Asked {
  kind: DinoWordKind;
  speech: string[];
  picture?: Picture;
  options: WordOption[];
  answer: number;
}

/** Tap the word tiles in order. `words` is the sentence; `options` the same words shuffled. */
export interface OrderPuzzle extends Asked {
  kind: 'order';
  speech: string[];
  picture: Picture;
  words: string[];
  options: string[];
}

export type DinoPuzzle = DinoSumPuzzle | ClockPuzzle | CoinsPuzzle | DinoWordPuzzle | OrderPuzzle;

/** Three number cards: the answer and two near it, never below nought. */
function numberCards(rng: Rng, result: number): { options: number[]; answer: number } {
  const nearby = [-2, -1, 1, 2, 3].map(d => result + d).filter(n => n >= 0);
  const options = shuffle(rng, [result, ...some(rng, nearby, 2)]);
  return { options, answer: options.indexOf(result) };
}

// ---- story sums: one step, then two steps from level 4 ----

const STORY_CAP = [10, 10, 15, 20, 15, 20, 20, 30, 40, 50];

/** One change to `have`: a gain or a loss that keeps the total within 1..cap. */
function storyStep(rng: Rng, have: number, cap: number, gain: boolean): { gain: boolean; n: number } {
  const canGain = cap - have >= 2;
  const up = have < 3 ? true : canGain && gain;
  return { gain: up, n: int(rng, 2, up ? cap - have : have - 1) };
}

function makeStory(level: number, rng: Rng): DinoSumPuzzle {
  const theme = pick(rng, STORY_THEMES);
  const cap = STORY_CAP[level]!;
  const start = int(rng, 2, cap - 2);
  const gainFirst = level === 0 || (level !== 1 && pick(rng, [true, false]));
  let total = start;
  const story: NonNullable<DinoSumPuzzle['story']> = [{ n: start, sign: '' }];
  const lines: Array<[[string, string], number]> = [[theme.start, start]];
  for (let i = 0; i < (level >= 4 ? 2 : 1); i++) {
    const step = storyStep(rng, total, cap, i === 0 ? gainFirst : pick(rng, [true, false]));
    total += step.gain ? step.n : -step.n;
    story.push({ n: step.n, sign: step.gain ? '+' : '−' });
    lines.push([step.gain ? theme.gain : theme.lose, step.n]);
  }
  const display = `${lines.map(([[a, b], n]) => `${a} ${n} ${b}`).join(' ')} ${theme.ask}`;
  const speech = [...lines.flatMap(([[a, b], n]) => [a, n, b]), theme.ask];
  const picture = { image: theme.image, label: theme.start[1].replace('.', '') };
  return { kind: 'story', level, display, speech, picture, story, ...numberCards(rng, total) };
}

// ---- equal sharing: always exact ----

/** [most dinos, most each] per level. */
const SHARE_LADDER = [[2, 3], [2, 5], [3, 3], [3, 4], [3, 5], [4, 5], [4, 6], [5, 6], [5, 8], [5, 10]] as const;

function makeShare(level: number, rng: Rng): DinoSumPuzzle {
  const [most, each] = SHARE_LADDER[level]!;
  const between = int(rng, 2, most);
  const result = int(rng, 1 + Math.floor(level / 3), each); // later levels never share out tiny piles
  const total = between * result;
  const { start, middle, end, ask } = SHARE_PARTS;
  return {
    kind: 'share', level, display: `${start} ${total} ${middle} ${between} ${end} ${ask}`,
    speech: [start, total, middle, between, end, ask], picture: { image: '🍃', label: 'leaves' },
    share: { total, between }, ...numberCards(rng, result),
  };
}

// ---- balance: what makes both sides weigh the same? ----

/** [weights on the left, known weights on the right, heaviest side] per level. */
const BALANCE_LADDER = [
  [2, 0, 5], [2, 0, 7], [2, 0, 10], [1, 1, 10], [1, 1, 12], [1, 1, 20], [2, 1, 20], [2, 1, 30], [3, 1, 40], [3, 1, 50],
] as const;

/** `n` whole weights of at least one that add up to `total`. */
function split(rng: Rng, total: number, n: number): number[] {
  const out: number[] = [];
  let rest = total;
  for (let left = n - 1; left > 0; left--) {
    const w = int(rng, 1, rest - left);
    out.push(w);
    rest -= w;
  }
  return [...out, rest];
}

function balanceSpeech(left: number[], right: number[]): (string | number)[] {
  const { ask, and, blank } = BALANCE_PARTS;
  const joined = (ns: number[]): (string | number)[] => ns.flatMap((n, i) => (i ? [and, n] : [n]));
  const rightSide = right.length ? [...joined(right), and, blank] : [blank];
  return [ask, BALANCE_PARTS.left, ...joined(left), BALANCE_PARTS.right, ...rightSide];
}

function makeBalance(level: number, rng: Rng): DinoSumPuzzle {
  const [onLeft, onRight, cap] = BALANCE_LADDER[level]!;
  const total = int(rng, Math.max(3, onLeft, Math.ceil(cap / 2)), cap);
  const left = split(rng, total, onLeft);
  const parts = split(rng, total, onRight + 1);
  const right = parts.slice(0, onRight);
  return {
    kind: 'balance', level, display: `${left.join(' + ')} = ${[...right, '□'].join(' + ')}`,
    speech: balanceSpeech(left, right), balance: { left, right }, ...numberCards(rng, parts[onRight]!),
  };
}

// ---- telling the time ----

function minutesFor(level: number): number[] {
  if (level <= 2) return [0];
  if (level <= 5) return [30, 30, 0];
  return level <= 7 ? [15, 15, 30, 0] : [45, 45, 15, 30, 0];
}

export function timeText({ hour, minute }: ClockTime): string {
  if (minute === 0) return `${hour} o'clock`;
  if (minute === 45) return `quarter to ${(hour % 12) + 1}`;
  return `${minute === 30 ? 'half' : 'quarter'} past ${hour}`;
}

function makeClock(level: number, rng: Rng): ClockPuzzle {
  const minutes = minutesFor(level);
  const clock = { hour: int(rng, 1, 12), minute: pick(rng, minutes) };
  const near = [-1, 0, 1].flatMap(d => [...new Set(minutes)].map(minute => ({ hour: ((clock.hour + d + 11) % 12) + 1, minute })));
  const times = shuffle(rng, [clock, ...some(rng, near.filter(t => t.hour !== clock.hour || t.minute !== clock.minute), 2)]);
  return {
    kind: 'clock', level, display: CLOCK_ASK, speech: [CLOCK_ASK], clock,
    options: times.map(t => ({ text: timeText(t) })), times, answer: times.indexOf(clock),
  };
}

// ---- coins ----

/** [coins in the answer, largest total, coin kinds] per level. */
const COIN_LADDER: ReadonlyArray<readonly [number, number, readonly number[]]> = [
  [2, 7, [1, 2, 5]], [2, 10, [1, 2, 5]], [2, 15, [1, 2, 5, 10]], [3, 15, [1, 2, 5, 10]], [3, 20, [1, 2, 5, 10]],
  [3, 25, [1, 2, 5, 10, 20]], [3, 30, [1, 2, 5, 10, 20]], [4, 30, [1, 2, 5, 10, 20]],
  [4, 50, [1, 2, 5, 10, 20]], [4, 50, [1, 2, 5, 10, 20]],
];

const sum = (ns: number[]): number => ns.reduce((a, b) => a + b, 0);
const largestFirst = (ns: number[]): number[] => [...ns].sort((a, b) => b - a);

/** `count` coins worth no more than `cap` in all. */
function handful(rng: Rng, count: number, cap: number, kinds: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const room = cap - sum(out) - (count - i - 1) * kinds[0]!;
    out.push(pick(rng, kinds.filter(c => c <= room)));
  }
  return largestFirst(out);
}

/** Every way of changing one coin: each is worth something else, so it is never also right. */
function nearMisses(coins: number[], kinds: readonly number[]): number[][] {
  const all = coins.flatMap((old, i) => kinds.filter(c => c !== old).map(c => largestFirst(coins.map((x, j) => (j === i ? c : x)))));
  return [...new Map(all.map(c => [c.join(), c])).values()];
}

/** The first handful worth at least half the cap, so later levels ask for bigger amounts. */
function goodHandful(rng: Rng, count: number, cap: number, kinds: readonly number[]): number[] {
  let best = handful(rng, count, cap, kinds);
  for (let i = 0; i < 8 && sum(best) * 2 < cap; i++) {
    const next = handful(rng, count, cap, kinds);
    if (sum(next) > sum(best)) best = next;
  }
  return best;
}

function makeCoins(level: number, rng: Rng): CoinsPuzzle {
  const [count, cap, kinds] = COIN_LADDER[level]!;
  const right = goodHandful(rng, count, cap, kinds);
  const amount = sum(right);
  const coins = shuffle(rng, [right, ...some(rng, nearMisses(right, kinds), 2)]);
  return {
    kind: 'coins', level, display: `Which coins make ${amount}p?`, speech: [COIN_PARTS.start, amount, COIN_PARTS.end],
    amount, coins, options: coins.map(c => ({ text: c.map(n => `${n}p`).join(' + ') })), answer: coins.indexOf(right),
  };
}

// ---- reading ----

/** How many reading items a level chooses between. */
export const READING_WINDOW = 7;
/** Each pool runs easy to hard; the window slides from the easy end at level 0 to the hard end at level 9. */
const atLevel = <T>(items: readonly T[], level: number): readonly T[] => {
  const from = Math.round((level * (items.length - READING_WINDOW)) / 9);
  return items.slice(from, from + READING_WINDOW);
};

function makeWords(kind: DinoWordKind, level: number, rng: Rng): DinoWordPuzzle {
  const { choices, ...prompt } = pick(rng, atLevel(DINO_QUESTIONS[kind], level));
  const options = shuffle(rng, choices);
  return { kind, level, ...prompt, options, answer: options.indexOf(choices[0]!) };
}

/** The words shuffled, never already in order. */
function muddle(rng: Rng, words: string[]): string[] {
  const out = shuffle(rng, words);
  return out.join(' ') === words.join(' ') ? [...out.slice(1), out[0]!] : out;
}

function makeOrder(level: number, rng: Rng): OrderPuzzle {
  const { text, image } = pick(rng, atLevel(ORDER_SENTENCES, level));
  const words = text.split(' ');
  return {
    kind: 'order', level, display: ORDER_ASK, speech: [ORDER_ASK, text], picture: { image, label: 'picture' },
    words, options: muddle(rng, words),
  };
}

export function makeDinoGame(kind: DinoKind, level: number, rng: Rng): DinoPuzzle {
  switch (kind) {
    case 'story': return makeStory(level, rng);
    case 'share': return makeShare(level, rng);
    case 'balance': return makeBalance(level, rng);
    case 'clock': return makeClock(level, rng);
    case 'coins': return makeCoins(level, rng);
    case 'order': return makeOrder(level, rng);
    default: return makeWords(kind, level, rng);
  }
}
