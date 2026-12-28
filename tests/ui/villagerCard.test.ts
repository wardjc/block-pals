// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { friendState } from '../../src/core/friendSave';
import { Inventory } from '../../src/core/inventory';
import { ItemId } from '../../src/core/items';
import { Friends } from '../../src/game/friendship';
import { ACCEPT_SETTLE_MS, VillagerCard } from '../../src/ui/villagerCard';

function setup() {
  const bag = new Inventory();
  bag.add(ItemId.Wheat, 5);
  const friends = new Friends(friendState({}), bag, () => '2026-12-28');
  let t = 1000;
  document.body.replaceChildren();
  const card = new VillagerCard(document.body, {
    friends, iconFor: id => `data:,${id}`, portrait: () => 'data:,', selected: () => 'hand',
    say: () => {}, changed: () => {}, openShop: () => {}, onOpenChange: () => {}, now: () => t,
  });
  const root = document.querySelector<HTMLElement>('.vcard')!;
  const tick = () => root.querySelector<HTMLButtonElement>('.vcard-tick')!;
  return { bag, friends, card, root, tick, wait: (ms: number) => { t += ms; } };
}

describe("a villager's card", () => {
  it('a double tap on yes takes the job but never hands things over', () => {
    const s = setup();
    s.card.open('bramble');
    s.wait(1000);
    s.tick().click();
    s.wait(200);
    s.tick().click();
    expect([s.bag.count(ItemId.Wheat), s.bag.count(ItemId.Coin), s.friends.active()?.who]).toEqual([5, 0, 'bramble']);
    s.wait(ACCEPT_SETTLE_MS);
    s.tick().click();
    expect([s.bag.count(ItemId.Wheat), s.bag.count(ItemId.Coin), s.friends.hearts('bramble')]).toEqual([2, 3, 1]);
  });

  it('Escape still closes it after a button has redrawn it', () => {
    const s = setup();
    s.card.open('bramble');
    s.wait(1000);
    s.tick().focus();
    s.tick().click();
    expect(s.root.contains(document.activeElement)).toBe(true);
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    expect(s.root.hidden).toBe(true);
  });
});
