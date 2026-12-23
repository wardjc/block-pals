import { describe, expect, it } from 'vitest';
import { Inventory } from '../../src/core/inventory';
import { mulberry32 } from '../../src/core/rng';
import { makeTrackPuzzle } from '../../src/core/puzzles';
import { newWizardState, buy, claimGift, puzzleReward, recordSolve } from '../../src/game/wizardTrade';
import { PuzzleSession, HELP_SECONDS } from '../../src/game/puzzleSession';
import { questionParts, wizardQuestionTexts } from '../../src/content/wizard';
import { STAR_BLOCKS } from '../../src/core/mythical';
import { tileFor, TILE_NAMES } from '../../src/render/atlas';
import { BlockId } from '../../src/core/blocks';

describe('Orlo’s tracks', () => {
  it.each([
    ['everyday', ['count', 'pattern', 'match', 'sum', 'skip', 'phonics', 'common', 'picture']],
    ['star', ['sum', 'double', 'half', 'groups', 'missing', 'vowel', 'spell', 'sentence']],
  ] as const)('draws every %s game with usable answers and voice parts', (track, kinds) => {
    const rng = mulberry32(13);
    const seen = new Set();
    const clips = new Set(wizardQuestionTexts());
    for (let i = 0; i < 800; i++) {
      const p = makeTrackPuzzle(track, i % 10, rng);
      seen.add(p.kind);
      if ('answer' in p) {
        expect(new Set(p.options.map(option => JSON.stringify(option))).size).toBe(p.options.length);
        expect(new PuzzleSession(p).pick(p.answer)).toBe('right');
      }
      if (p.kind === 'sum') {
        const [a, sign, b] = p.display.split(' ');
        const result = sign === '+' ? Number(a) + Number(b) : Number(a) - Number(b);
        expect(result).toBeGreaterThanOrEqual(0);
        expect(p.options[p.answer]).toBe(result);
        expect(Math.max(Number(a), Number(b), result)).toBeLessThanOrEqual(track === 'star' ? 100 : 20);
        expect(Boolean(p.counters)).toBe(track === 'everyday');
      }
      if (p.kind === 'skip') {
        const [a, b, c] = p.display.split(', ').map(Number);
        expect([2, 5, 10]).toContain(b - a);
        expect(c - b).toBe(b - a);
        expect(p.options[p.answer]).toBe(c + b - a);
      }
      if (p.kind === 'missing') {
        const [left, sign, right, , result] = p.display.split(' ');
        const a = left === '□' ? p.options[p.answer] : Number(left);
        const b = right === '□' ? p.options[p.answer] : Number(right);
        expect(sign === '+' ? a + b : a - b).toBe(Number(result));
      }
      if (p.kind === 'groups') {
        expect([2, 5, 10]).toContain(p.groups?.size);
        expect(p.options[p.answer]).toBe(p.groups!.size * p.groups!.count);
      }
      const parts = questionParts(p);
      if (!['count', 'match', 'pattern'].includes(p.kind)) expect(parts.length).toBeGreaterThan(0);
      for (const part of parts) expect(clips.has(part), part).toBe(true);
    }
    expect([...seen].sort()).toEqual([...kinds].sort());
  });

  it('builds a word in order with separate copies of repeated letters', () => {
    const session = new PuzzleSession({ kind: 'spell', level: 2, word: 'seed', options: ['e', 's', 'd', 'e'] });
    expect(session.pick(2)).toBe('wrong');
    expect(session.pick(1)).toBe('placed');
    expect(session.pick(0)).toBe('placed');
    expect(session.pick(0)).toBe('already');
    expect(session.pick(3)).toBe('placed');
    expect(session.pick(2)).toBe('right');
    expect(session.clean()).toBe(true);
  });

  it('finishes an unfinished word with the usual help', () => {
    const session = new PuzzleSession({ kind: 'spell', level: 2, word: 'seed', options: ['e', 's', 'd', 'e'] });
    session.pick(1);
    session.update(HELP_SECONDS);
    expect(session.helped).toBe(true);
    expect(session.letters.map(i => session.puzzle.options[i]).join('')).toBe('seed');
  });

  it('records progress independently and grants Star blocks only as Star rewards', () => {
    const bag = new Inventory();
    const state = newWizardState();
    for (const id of [48, 49, 50, 51, 52, 53, 54, 55]) {
      expect(claimGift(bag, id, state).ok).toBe(false);
      expect(buy(bag, id).ok).toBe(false);
      expect(puzzleReward(bag, undefined, 'star', state)?.kind).toBe(id);
    }
    const ordinary = puzzleReward(bag, undefined, 'everyday', state);
    expect(ordinary?.kind).toBe(40);
    recordSolve(state, { clean: () => true }, 'star');
    recordSolve(state, { clean: () => false }, 'everyday');
    expect(state).toMatchObject({ solved: 1, clean: 0, star: { solved: 1, clean: 1 }, starBlocks: { 48: 1, 55: 1 } });
  });

  it('appends one distinct tile per Star block after all previous atlas tiles', () => {
    expect([...STAR_BLOCKS]).toEqual([48, 49, 50, 51, 52, 53, 54, 55]);
    const tiles = STAR_BLOCKS.map(id => tileFor(id as BlockId, 'top'));
    expect(new Set(tiles).size).toBe(8);
    expect(TILE_NAMES.slice(56, 64)).toEqual(tiles);
  });
});
