import { describe, expect, test } from 'vitest';
import { JOB_LINES, friendTexts } from '../../src/content/friendWords';
import { JOBS } from '../../src/content/jobs';
import { BlockId } from '../../src/core/blocks';
import { FOLK, friendState, mergeFriendship } from '../../src/core/friendSave';
import { Inventory } from '../../src/core/inventory';
import { ItemId } from '../../src/core/items';
import { Friends, REST_SECONDS } from '../../src/game/friendship';

const make = (saved: unknown = {}) => {
  const bag = new Inventory();
  let day = '2026-12-28';
  const friends = new Friends(friendState(saved), bag, () => day);
  return { bag, friends, setDay: (d: string) => { day = d; } };
};

describe('jobs', () => {
  test('a bring job takes nothing until the tick, and only when there is enough', () => {
    const { bag, friends } = make();
    expect(friends.accept('bramble')).toBe(true);
    bag.add(ItemId.Wheat, 2);
    expect(friends.finish('bramble')).toBe('notYet');
    expect(bag.count(ItemId.Wheat)).toBe(2);
    bag.add(ItemId.Wheat, 3);
    expect(friends.active()).toMatchObject({ have: 3, ready: true });
    expect(friends.finish('willow')).toBe('notYet');
    expect(friends.finish('bramble')).toBe('done');
    expect([bag.count(ItemId.Wheat), bag.count(ItemId.Coin), friends.hearts('bramble')]).toEqual([2, 3, 1]);
    expect(friends.active()).toBeNull();
  });

  test('a do job counts only from the yes', () => {
    const { friends } = make();
    expect(friends.did('plant')).toBe(false);
    friends.accept('fern');
    expect(friends.did('feed')).toBe(false);
    expect(friends.did('plant', 5)).toBe(true);
    expect(friends.active()).toMatchObject({ have: 3, ready: true });
  });

  test('coins stop at 99 and the heart still comes', () => {
    const { bag, friends } = make();
    bag.add(ItemId.Coin, 98);
    friends.accept('pebble');
    bag.add(BlockId.Stone, 5);
    expect(friends.finish('pebble')).toBe('done');
    expect([bag.count(ItemId.Coin), friends.hearts('pebble')]).toEqual([99, 1]);
  });

  test('a finished job rests them, then the next one is different; putting one down takes nothing', () => {
    const { bag, friends } = make();
    friends.accept('willow');
    bag.add(ItemId.Wool, 1);
    friends.finish('willow');
    expect(friends.offer('willow')).toBeNull();
    friends.tick(REST_SECONDS + 1);
    expect(friends.offer('willow')!.kind).toBe('cat');
    friends.accept('willow');
    bag.add(ItemId.Apple, 2);
    expect(friends.another('willow')).toBe(true);
    expect(friends.offer('willow')!.id).toBe(ItemId.Apple);
    friends.accept('willow');
    friends.accept('bramble'); // only one at a time
    expect(friends.active()!.who).toBe('bramble');
    expect(bag.count(ItemId.Apple)).toBe(2);
    expect(friends.offer('willow')!.id).toBe(ItemId.Apple);
  });

  test('no villager offers the same job twice running, and every job has its own words', () => {
    for (const who of FOLK) {
      expect(JOBS[who].length).toBeGreaterThan(1);
      expect(new Set(JOBS[who].map(j => j.say)).size).toBe(JOB_LINES[who].length);
      expect(JOBS[who].map(j => j.say)).toEqual(JOB_LINES[who]);
      for (const j of JOBS[who]) expect(j.n).toBeLessThanOrEqual(5);
      expect(JOBS[who].some(j => j.id === ItemId.Gem)).toBe(false);
    }
  });

  test('the words are short, British and without cheers', () => {
    const all = FOLK.flatMap(friendTexts);
    expect(all.length).toBeLessThanOrEqual(70);
    for (const line of all) {
      expect(line.split(/\s+/).length, line).toBeLessThanOrEqual(12);
      expect(line).not.toMatch(/\b(yay|hooray|hmm+|ooh+|color|favorite|tap|click|read|lost|fail)\b/i);
    }
  });
});

describe('hearts and presents', () => {
  test('a favourite is worth one heart a day; other food is never taken', () => {
    const { bag, friends, setDay } = make();
    bag.add(ItemId.Cake, 3);
    bag.add(ItemId.Apple, 1);
    expect(friends.foodFor('bramble', 'hand')).toBe(ItemId.Cake);
    expect(friends.share('bramble', ItemId.Cake)).toBe('heart');
    expect(friends.share('bramble', ItemId.Cake)).toBe('thanks');
    expect(friends.share('bramble', ItemId.Apple)).toBe('thanks');
    expect([bag.count(ItemId.Cake), bag.count(ItemId.Apple), friends.hearts('bramble')]).toEqual([2, 1, 1]);
    setDay('2026-12-29');
    expect(friends.share('bramble', ItemId.Cake)).toBe('heart');
    expect(friends.foodFor('willow', 'hand')).toBeNull();
    expect(friends.foodFor('willow', ItemId.Apple)).toBe(ItemId.Apple);
    expect(friends.foodFor('willow', ItemId.Wheat)).toBeNull();
  });

  test('a date saved while the clock was far ahead never holds a heart back, and gives way to a real one', () => {
    const { bag, friends } = make({ shared: { bramble: '2030-01-01' } });
    bag.add(ItemId.Cake, 2);
    expect(friends.share('bramble', ItemId.Cake)).toBe('heart');
    expect(friends.share('bramble', ItemId.Cake)).toBe('thanks');
    const merged = mergeFriendship(friends.state, { shared: { bramble: '2030-01-01' } }, '2026-12-28');
    expect(merged?.shared?.bramble).toBe('2026-12-28');
    // One day ahead may just be midnight in another tab.
    expect(mergeFriendship({ shared: { fern: '2026-12-29' } }, { shared: { fern: '2026-12-28' } }, '2026-12-28')?.shared?.fern).toBe('2026-12-29');
  });

  test('the first trade is worth one heart, once', () => {
    const { friends } = make();
    expect(friends.traded('pebble')).toBe(true);
    expect(friends.traded('pebble')).toBe(false);
    expect(friends.hearts('pebble')).toBe(1);
  });

  test('a present comes in full or waits, and never twice', () => {
    const { bag, friends } = make({ hearts: { pebble: 5 } });
    bag.add(BlockId.Lamp, 95);
    expect(friends.present('pebble')).toBe('waiting');
    expect(bag.count(BlockId.Lamp)).toBe(95);
    bag.remove(BlockId.Lamp, 10);
    expect(friends.present('pebble')).toBe('given');
    expect(bag.count(BlockId.Lamp)).toBe(93);
    expect(friends.present('pebble')).toBeNull();
    expect(friends.present('fern')).toBeNull();
  });
});
