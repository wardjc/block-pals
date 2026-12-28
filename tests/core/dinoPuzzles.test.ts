import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DINO_NUMBER_MAX, DINO_QUESTIONS, ORDER_SENTENCES, STORY_THEMES } from '../../src/content/dinoWords';
import { spokenLines } from '../../src/content/spoken';
import { numberQuestionPart, questionParts } from '../../src/content/wizard';
import { DINO_KINDS, makeDinoGame, type DinoKind, type DinoPuzzle, type DinoWordPuzzle } from '../../src/core/dinoPuzzles';
import { MAX_LEVEL, makeTrackPuzzle, type Puzzle } from '../../src/core/puzzles';
import { mulberry32 } from '../../src/core/rng';
import { HELP_SECONDS, PuzzleSession } from '../../src/game/puzzleSession';

const LEVELS = [...Array(MAX_LEVEL + 1).keys()];
const many = (kind: DinoKind, level: number, n = 200): DinoPuzzle[] => {
  const rng = mulberry32(1000 + level);
  return Array.from({ length: n }, () => makeDinoGame(kind, level, rng));
};
const all = (kind: DinoKind): DinoPuzzle[] => LEVELS.flatMap(level => many(kind, level));
const numbers = (text: string): number[] => (text.match(/\d+/g) ?? []).map(Number);
/** The one card that equals `right`: exactly one, and it is the marked answer. */
function expectOnly<T>(options: T[], answer: number, right: (o: T) => boolean): void {
  expect(options.filter(right)).toHaveLength(1);
  expect(right(options[answer]!)).toBe(true);
}

/** Written out here by hand, never read from the content. */
const TALE_ANSWERS: Record<string, string> = {
  'What colour is the ball?': 'red', 'Where does Dot swim?': 'pond', 'What is in the nest?': 'egg',
  'What does Spike find?': 'shell', 'What does Rex put on?': 'hat', 'Who gets the bit of cake?': 'Rex',
  'Where is the kite stuck?': 'in a tree', 'Where does the bug land?': 'on her nose', 'What colour is the dog?': 'white',
  'Where is the frog now?': 'in the pond', 'What is the den made of?': 'sticks', 'What does Rex pick?': 'a plum',
  'When does Dot see the star?': 'at night', 'Where does Spike have a drink?': 'at the top of the hill',
  'Who found the sock?': 'Dot', 'Why did Spike put on boots?': 'the path was muddy', 'Who drew the star?': 'Spike',
  'Why does his tummy rumble?': 'he is hungry', 'Who got the hat back?': 'Rex', 'Why did the seed grow?': 'it had water',
  'Why did Dot shut the window?': 'the air was chilly', 'Who got to the gate first?': 'Rex',
};
const OPPOSITES: Record<string, string> = {
  big: 'small', hot: 'cold', up: 'down', day: 'night', wet: 'dry', happy: 'sad', fast: 'slow', open: 'shut', full: 'empty',
  early: 'late', heavy: 'light', above: 'below', before: 'after', noisy: 'quiet', rough: 'smooth', first: 'last',
};
/** The one card that rhymes with each word, spelt alike or not. */
const RHYMES: Record<string, string> = {
  cat: 'hat', dog: 'log', bee: 'tree', sun: 'bun', car: 'star', cake: 'snake', frog: 'fog', night: 'kite', chair: 'bear',
  blue: 'shoe', snow: 'toe', door: 'floor',
};
const RIDDLE_ANSWERS: Record<string, string> = {
  'I say moo.': 'cow', 'I say woof.': 'dog', 'I lay eggs.': 'hen', 'I can buzz.': 'bee', 'I am green.': 'frog',
  'I swim all day.': 'fish', 'I say baa.': 'sheep', 'I say quack.': 'duck', 'I am very slow.': 'snail',
  'I hoot at night.': 'owl', 'I have long ears.': 'rabbit', 'I say neigh.': 'horse', 'I am very big and grey.': 'elephant',
  'I say meow.': 'cat', 'I am a bird that cannot fly.': 'penguin', 'My neck is very long.': 'giraffe',
  'I sleep upside down.': 'bat', 'I walk sideways on the sand.': 'crab', 'I have eight legs.': 'spider',
  'I have eight arms.': 'octopus', 'I carry my baby in a pouch.': 'kangaroo', 'I start as a caterpillar.': 'butterfly',
};
const PICTURE_WORDS: Record<string, string> = {
  '🐑': 'lamb', '👍': 'thumb', '👻': 'ghost', '🏰': 'castle', '🚀': 'rocket', '🌈': 'rainbow', '🏝️': 'island', '✍️': 'write',
  '🐘': 'elephant', '☂️': 'umbrella', '🐙': 'octopus', '🦋': 'butterfly', '🎃': 'pumpkin', '🦕': 'dinosaur', '🐋': 'whale', '👂': 'listen', '🌉': 'bridge', '🍪': 'biscuit', '🎸': 'guitar',
  '🍂': 'autumn', '✂️': 'scissors', '🎄': 'Christmas',
};

describe('dinosaur maths, recomputed from the words on the card', () => {
  it('story sums: one step, then two steps from level 4, within 20 and then 50', () => {
    const gains = STORY_THEMES.map(t => t.gain[0]);
    for (const p of all('story')) {
      if (p.kind !== 'story') throw new Error(p.kind);
      const spoken = p.speech as (string | number)[];
      const [start, ...steps] = spoken.flatMap((part, i) => (typeof part === 'number' ? [{ n: part, word: spoken[i - 1] as string }] : []));
      let total = start!.n;
      for (const step of steps) {
        total += gains.includes(step.word) ? step.n : -step.n;
        expect(total).toBeGreaterThanOrEqual(1);
        expect(total).toBeLessThanOrEqual(p.level <= 1 ? 10 : p.level <= 5 ? 20 : DINO_NUMBER_MAX);
        expect(step.n).toBeGreaterThanOrEqual(2);
      }
      expect(steps).toHaveLength(p.level >= 4 ? 2 : 1);
      expect(numbers(p.display)).toEqual([start!, ...steps].map(s => s.n));
      expectOnly(p.options, p.answer, o => o === total);
    }
  });

  it('sharing is always exact', () => {
    for (const p of all('share')) {
      if (p.kind !== 'share') throw new Error(p.kind);
      const [total, between] = numbers(p.display) as [number, number];
      expect(total % between).toBe(0);
      expect(between).toBeGreaterThanOrEqual(2);
      expect(total).toBeLessThanOrEqual(DINO_NUMBER_MAX);
      expect(p.share).toEqual({ total, between });
      expectOnly(p.options, p.answer, o => o * between === total);
    }
  });

  it('balance: only one weight makes the sides equal', () => {
    for (const p of all('balance')) {
      if (p.kind !== 'balance') throw new Error(p.kind);
      const [left, right] = p.display.split(' = ').map(numbers) as [number[], number[]];
      const heavy = left.reduce((a, b) => a + b, 0);
      const known = right.reduce((a, b) => a + b, 0);
      expect(heavy).toBeLessThanOrEqual(DINO_NUMBER_MAX);
      expect(heavy - known).toBeGreaterThanOrEqual(1);
      expect(p.balance).toEqual({ left, right });
      expectOnly(p.options, p.answer, o => known + o === heavy);
    }
  });

  it('clock: o’clock, then half past, then the quarters', () => {
    const read = (text: string): string => {
      const h = numbers(text)[0]!;
      if (text.endsWith("o'clock")) return `${h}:0`;
      if (text.startsWith('half past')) return `${h}:30`;
      return text.startsWith('quarter past') ? `${h}:15` : `${h === 1 ? 12 : h - 1}:45`;
    };
    const seen = LEVELS.map(() => new Set<number>());
    for (const p of all('clock')) {
      if (p.kind !== 'clock') throw new Error(p.kind);
      const { hour, minute } = p.clock;
      expect(hour >= 1 && hour <= 12).toBe(true);
      seen[p.level]!.add(minute);
      expect(new Set(p.options.map(o => o.text)).size).toBe(3);
      expectOnly(p.options, p.answer, o => read(o.text!) === `${hour}:${minute}`);
    }
    expect([...seen[0]!]).toEqual([0]);
    expect(seen[3]!.has(30) && !seen[3]!.has(15)).toBe(true);
    expect(seen[6]!.has(15) && !seen[6]!.has(45)).toBe(true);
    expect(seen[9]!.has(45)).toBe(true);
  });

  it('coins: real UK coins, and only one card makes the amount', () => {
    for (const p of all('coins')) {
      if (p.kind !== 'coins') throw new Error(p.kind);
      const amount = numbers(p.display)[0]!;
      expect(amount).toBe(p.amount);
      expect(amount).toBeLessThanOrEqual(DINO_NUMBER_MAX);
      expect(p.coins).toEqual(p.options.map(o => numbers(o.text!)));
      for (const coin of p.coins.flat()) expect([1, 2, 5, 10, 20]).toContain(coin);
      expect(new Set(p.options.map(o => o.text)).size).toBe(3);
      expectOnly(p.coins, p.answer, c => c.reduce((a, b) => a + b, 0) === amount);
    }
  });
});

describe('dinosaur reading', () => {
  it('has at least 12 items of every kind', () => {
    for (const rows of Object.values(DINO_QUESTIONS)) expect(rows.length).toBeGreaterThanOrEqual(12);
    expect(ORDER_SENTENCES.length).toBeGreaterThanOrEqual(12);
  });

  it('gets harder: levels 0 and 9 share nothing, and every level has at least 6 items of each kind', () => {
    for (const kind of ['tale', 'order', 'opposite', 'riddle', 'tricky'] as const) {
      const pools = LEVELS.map(level => new Set(many(kind, level).map(p => p.speech.join(' ') + ('picture' in p ? p.picture?.image : ''))));
      for (const pool of pools) expect(pool.size, kind).toBeGreaterThanOrEqual(6);
      expect([...pools[0]!].filter(item => pools[9]!.has(item)), kind).toEqual([]);
    }
    const length = (level: number): number[] =>
      many('order', level).map(p => (p.kind === 'order' ? p.words.length : 0));
    expect(Math.max(...length(0))).toBeLessThanOrEqual(5);
    expect(Math.min(...length(9))).toBeGreaterThanOrEqual(6);
    expect(Math.max(...length(9))).toBeLessThanOrEqual(7);
    for (const p of many('tale', 9)) if (p.kind === 'tale') expect(p.speech).toHaveLength(4);
  });

  it('every item of every kind has exactly one right card', () => {
    const rightFor: Record<string, (p: DinoWordPuzzle, text: string) => boolean> = {
      tale: (p, text) => text === TALE_ANSWERS[p.speech.at(-1)!],
      riddle: (p, text) => text === RIDDLE_ANSWERS[p.speech[0]!],
      tricky: (p, text) => text === PICTURE_WORDS[p.picture!.image],
      opposite: (p, text) => {
        const asked = p.display.replace('?', '').split(' ').at(-1)!;
        return p.display.startsWith('Which word rhymes') ? text === RHYMES[asked] : text === OPPOSITES[asked];
      },
    };
    for (const kind of ['tale', 'riddle', 'tricky', 'opposite'] as const) {
      const seen = new Set<string>();
      for (const p of all(kind)) {
        if (!('answer' in p)) throw new Error(p.kind);
        const asked = p as DinoWordPuzzle;
        seen.add(asked.display + asked.picture?.image);
        expect(new Set(asked.options.map(o => o.text)).size).toBe(asked.options.length);
        expectOnly(asked.options, asked.answer, o => rightFor[kind]!(asked, o.text!));
      }
      expect(seen.size, kind).toBe(DINO_QUESTIONS[kind].length);
    }
  });

  it('word order: the tiles are the spoken sentence, muddled, and tapping them in order solves it', () => {
    for (const p of all('order')) {
      if (p.kind !== 'order') throw new Error(p.kind);
      const sentence = p.speech[1]!;
      expect(p.words.join(' ')).toBe(sentence);
      expect([...p.options].sort()).toEqual([...p.words].sort());
      expect(p.options.join(' ')).not.toBe(sentence);
      const session = new PuzzleSession(p);
      const tapped: string[] = [];
      for (const word of sentence.split(' ')) {
        const i = session.nextLetter();
        expect(p.options[i]).toBe(word);
        tapped.push(p.options[i]!);
        session.pick(i);
      }
      expect(tapped.join(' ')).toBe(sentence);
      expect(session.clean()).toBe(true);
    }
  });

  it('a wrong word only nudges, and the professor can always finish it', () => {
    const p = { kind: 'order', level: 0, display: '', speech: [], picture: { image: '', label: '' },
      words: ['I', 'can', 'hop.'], options: ['hop.', 'I', 'can'] } as const;
    const session = new PuzzleSession(p as unknown as Puzzle);
    expect(session.pick(0)).toBe('wrong');
    expect(session.pick(1)).toBe('placed');
    session.update(HELP_SECONDS);
    expect(session.helped).toBe(true);
    expect(session.letters.map(i => p.options[i]).join(' ')).toBe('I can hop.');
  });

  it('every sentence is short, British and kind', () => {
    const lines = spokenLines().fossil!;
    for (const line of lines) {
      for (const sentence of line.split(/[.?!]/)) expect(sentence.trim().split(/\s+/).length, line).toBeLessThanOrEqual(9);
      expect(line).not.toMatch(/\b(colors?|gray|mom|die|dead|kill|hurt|wrong|stupid|bad)\b/i);
    }
  });
});

describe('the dino track', () => {
  it('draws all ten kinds, never the same puzzle twice running or one kind three times', () => {
    const rng = mulberry32(5);
    const seen = new Set<string>();
    let last: Puzzle | undefined, before: Puzzle | undefined;
    for (let i = 0; i < 1500; i++) {
      const p = makeTrackPuzzle('dino', i % 10, rng, last, before);
      seen.add(p.kind);
      if (last) expect(JSON.stringify(p)).not.toBe(JSON.stringify(last));
      expect(last?.kind === p.kind && before?.kind === p.kind).toBe(false);
      if ('answer' in p) expect(new PuzzleSession(p).pick(p.answer)).toBe('right');
      before = last; last = p;
    }
    expect([...seen].sort()).toEqual([...DINO_KINDS].sort());
  });

  it('every spoken part of every question is listed for the voice exporter', () => {
    const clips = new Set(spokenLines().fossil);
    for (const p of DINO_KINDS.flatMap(all)) {
      const parts = questionParts(p);
      expect(parts.length).toBeGreaterThan(0);
      for (const part of parts) expect(clips.has(part), part).toBe(true);
    }
    expect(clips.has(numberQuestionPart(DINO_NUMBER_MAX))).toBe(true);
  });

  it('leaves the everyday and Star random streams as they were', () => {
    const hash = (track: 'everyday' | 'star'): string => {
      const rng = mulberry32(2024);
      const out: Puzzle[] = [];
      for (let i = 0; i < 500; i++) out.push(makeTrackPuzzle(track, i % 10, rng, out[i - 1], out[i - 2]));
      return createHash('sha1').update(JSON.stringify(out)).digest('hex');
    };
    expect(hash('everyday')).toBe('b14b71fd6e56249bae8503f11f70e3e9acd0a3c7');
    expect(hash('star')).toBe('e2bb4bb6b46ab80a3df34afcbb426c6f2b1fede2');
  });
});
