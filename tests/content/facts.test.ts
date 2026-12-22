import { describe, expect, test } from 'vitest';
import { BLOCKS, BlockId, isCarriable } from '../../src/core/blocks';
import { ITEMS, ItemId, stackName, type StackId } from '../../src/core/items';
import { FACTS, factFor, factLines, factSpeech } from '../../src/content/facts';
import { spokenLines } from '../../src/content/spoken';

const stackIds = [
  ...Object.values(BLOCKS).filter(b => isCarriable(b.id)).map(b => b.id as number),
  ...Object.values(ITEMS).map(i => i.id as number),
];
const fact = (id: number) => FACTS[stackName(id as StackId)];
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const sentences = (s: string) => (s.match(/[.!?](\s|$)/g) ?? []).length;

describe('block facts', () => {
  test('every stack he can hold has a name and a fact (so a future block cannot be forgotten)', () => {
    const missing = stackIds.filter(id => !fact(id));
    expect(missing.map(id => BLOCKS[id as BlockId]?.name ?? ITEMS[id as ItemId]?.name)).toEqual([]);
    for (const b of Object.values(BLOCKS)) if (b.collectable && isCarriable(b.id)) expect(factFor(b.name), b.name).not.toBeNull();
  });
  test('nothing extra: every fact belongs to a stack', () => {
    const names = stackIds.map(id => stackName(id as StackId));
    expect(Object.keys(FACTS).filter(n => !names.includes(n))).toEqual([]);
  });
  test('names are capitalised; facts are short, simple and gentle', () => {
    for (const [id, f] of Object.entries(FACTS)) {
      expect(f.name, id).toMatch(/^[A-Z]/);
      expect(f.fact, id).toMatch(/[.!]$/);
      expect(sentences(f.fact), `${f.name}: sentences`).toBeLessThanOrEqual(2);
      expect(words(f.fact), `${f.name}: words`).toBeLessThanOrEqual(24);
      expect(`${f.name} ${f.fact}`, f.name).not.toMatch(/\b(tap|taps|tapping|click|touch|dead|die|dies|died|death|kill|killed|meat|blood|colors?|gray|grey|armor|flavor)\b/i);
    }
  });
  test('make-believe things say so plainly', () => {
    const magic = [BlockId.StarlightCrystal, BlockId.RainbowBlock, BlockId.CloudBlock, BlockId.MoonBlock, BlockId.SunBlock,
      BlockId.DragonScaleBlock, BlockId.StarBlock, BlockId.MagicMirror, ItemId.MagicWand];
    for (const id of magic) expect(fact(id).fact, fact(id).name).toContain("Orlo's magic makes this.");
    for (const id of [BlockId.GlowMushroom, BlockId.CrystalBlue, BlockId.CrystalPink, BlockId.CrystalGreen]) expect(fact(id).fact).toContain('make-believe');
  });
  test('Pip says the name then the fact, as one clip line, and the exporter knows every one', () => {
    const f = FACTS.stone;
    expect(factSpeech(f)).toBe(`Stone. ${f.fact}`);
    const lines = factLines();
    expect(new Set(lines).size).toBe(lines.length);
    for (const l of lines) expect(spokenLines().pip).toContain(l);
  });
});
