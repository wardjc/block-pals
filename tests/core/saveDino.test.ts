import { describe, expect, it } from 'vitest';
import { LEGACY_SAVE_KEY, SAVE_KEY, V2_SAVE_KEY, inspectSave, readSave, storeSave, type SaveData } from '../../src/core/save';
import type { WizardState } from '../../src/game/wizardTrade';

function memory(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: k => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: k => void map.delete(k),
    clear: () => map.clear(), key: i => [...map.keys()][i] ?? null, get length() { return map.size; },
  };
}
const save = (wizard?: unknown, version = 3): SaveData => ({
  version, gen: 1, seed: 7, origin: [48, 48, 48], edits: [[50, 50, 50, 1]], inventory: { 80: 4, 1: 2 },
  player: { x: 60, y: 60, z: 60 }, flags: { ledToVillage: false }, ...(wizard === undefined ? {} : { wizard }),
}) as unknown as SaveData;
const base = { gift: true, met: true, led: false, solved: 5, clean: 3, bought: 1 };
const old = { ...base, star: { clean: 2, solved: 4 }, starBlocks: { 48: 1 } };
const dinoFields = { dino: { clean: 4, solved: 9 }, bones: 9, dinoBlocks: { 80: 6, 83: 2 } };
const loaded = (wizard: unknown) => inspectSave(JSON.stringify(save(wizard)), [3])!.data.wizard;
const stored = (s: Storage) => (JSON.parse(s.getItem(SAVE_KEY)!) as { wizard: WizardState }).wizard;

describe('dinosaur fields in the save', () => {
  it('loads an old save exactly as before, adding nothing', () => {
    expect(JSON.stringify(loaded(old))).toBe(JSON.stringify({ ...base, star: old.star, starBlocks: old.starBlocks }));
    expect(loaded(undefined)).toBeUndefined();
  });

  it('round-trips the new fields and keeps the dinosaur blocks in the bag', () => {
    expect(loaded({ ...old, ...dinoFields })).toEqual({ ...old, ...dinoFields });
    expect(inspectSave(JSON.stringify(save()), [3])!.data.inventory).toEqual({ 80: 4, 1: 2 });
  });

  it('drops damaged new fields one by one, without touching the rest', () => {
    for (const bad of [null, 'x', -3, 2.5, [], true]) {
      const data = inspectSave(JSON.stringify(save({ ...old, dino: bad, bones: bad, dinoBlocks: bad })), [3]);
      expect(data!.data.wizard).toEqual(old);
      expect(data!.data.edits).toHaveLength(1);
    }
    expect(loaded({ ...old, bones: 500, dino: { clean: 3 }, dinoBlocks: { 80: -1, 81: 'two', 99: 5, 82: 3 } }))
      .toEqual({ ...old, bones: 18, dino: { clean: 3, solved: 3 }, dinoBlocks: { 82: 3 } });
  });

  it.each([
    ['no fields', base],
    ['lower counts', { ...base, dino: { clean: 1, solved: 1 }, bones: 2, dinoBlocks: { 80: 2 } }],
  ])('a stale tab with %s never lowers a count', (_, stale) => {
    const s = memory();
    expect(storeSave(s, save({ ...old, ...dinoFields }))).toBe(true);
    expect(storeSave(s, save(stale))).toBe(true);
    expect(stored(s)).toMatchObject(dinoFields);
  });

  it('takes the larger of each count from either side', () => {
    const s = memory();
    storeSave(s, save({ ...base, ...dinoFields }));
    storeSave(s, save({ ...base, dino: { clean: 6, solved: 7 }, bones: 11, dinoBlocks: { 80: 2, 81: 4 } }));
    expect(stored(s)).toMatchObject({ dino: { clean: 6, solved: 9 }, bones: 11, dinoBlocks: { 80: 6, 81: 4, 83: 2 } });
  });

  it.each([[V2_SAVE_KEY, 2], [LEGACY_SAVE_KEY, 1]])('never writes the old key %s, and ignores new fields there', (key, version) => {
    const s = memory();
    const raw = JSON.stringify({ ...save({ ...base, ...dinoFields }, version), player: { x: 10, y: 10, z: 10 }, edits: [] });
    s.setItem(key, raw);
    const data = readSave(s)!;
    expect(data.wizard?.bones).toBeUndefined();
    expect(data.wizard?.dino).toBeUndefined();
    storeSave(s, { ...data, wizard: { ...base, ...dinoFields } });
    expect(s.getItem(key)).toBe(raw);
  });
});
