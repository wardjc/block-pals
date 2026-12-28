import { FRIEND_LINES } from '../content/friendWords';
import { VILLAGERS, type HomeVillagerId } from '../content/villagers';
import { MAX_HEARTS, PRESENTS } from '../core/friendSave';
import { ItemId, stackName, type StackId } from '../core/items';
import { SHOP_IDS, type ShopId } from '../core/shops';
import type { Friends } from '../game/friendship';
import type { Action } from '../input/mapping';
import { createDebouncer } from '../input/tap';
import { controlIcons, itemIcons } from './icons';
import { jobLabel, jobPicture } from './jobPicture';
import { stackPicture, svgPicture } from './picture';
import { GHOST_CLICK_MS, countPicture } from './wizard';

/**
 * A villager's card: their portrait, five hearts and big pictures of what can be done. No reading:
 * the villager says it, and every button is a picture. Food is only ever given with the food button,
 * and things are only ever taken on the tick.
 */
export interface VillagerCardDeps {
  friends: Friends;
  iconFor(id: StackId): string;
  /** A picture of the villager. */
  portrait(who: HomeVillagerId): string;
  selected(): StackId | 'hand';
  say(who: HomeVillagerId, text: string): void;
  /** Something changed that must be saved and redrawn. */
  changed(): void;
  openShop(shop: ShopId): void;
  onOpenChange(open: boolean): void;
  sfx?: { tap(): void; gift(): void; nudge(): void };
  now?: () => number;
}

const el = (tag: string, cls: string, text?: string): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const button = (cls: string, label: string, text?: string): HTMLButtonElement => {
  const b = el('button', cls, text) as HTMLButtonElement;
  b.type = 'button';
  b.setAttribute('aria-label', label);
  return b;
};

/** The hand-over tick takes the place of the yes tick: this long after a yes it does nothing. */
export const ACCEPT_SETTLE_MS = 700;

export class VillagerCard {
  private acceptedAt = -Infinity;
  private readonly root = el('div', 'vcard');
  private readonly box = el('div', 'vcard-box');
  private who_: HomeVillagerId = 'bramble';
  private open_ = false;
  private lastLine = '';
  /** The present has just gone into his bag: its picture stays on the card until it closes. */
  private justGiven = false;
  private openedAt = -Infinity;
  private readonly allow = createDebouncer(150);
  private focus = 0;
  private padX = 0;
  private padY = 0;
  private padUsed = false;

  constructor(host: HTMLElement, private readonly deps: VillagerCardDeps) {
    this.root.hidden = true;
    this.root.tabIndex = -1;
    this.root.addEventListener('keydown', e => {
      if ((e as KeyboardEvent).key === 'Escape') { e.preventDefault(); this.close(); }
    });
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'])
      this.root.addEventListener(type, e => e.stopPropagation());
    // The tap that opened the card is followed by the browser's own click: never a choice.
    this.root.addEventListener('click', e => {
      if (this.now() - this.openedAt < GHOST_CLICK_MS) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    this.root.appendChild(this.box);
    host.appendChild(this.root);
  }

  get isOpen(): boolean { return this.open_; }
  get who(): HomeVillagerId { return this.who_; }

  private now(): number { return this.deps.now ? this.deps.now() : performance.now(); }

  open(who: HomeVillagerId): void {
    if (this.open_) return;
    this.open_ = true;
    this.who_ = who;
    this.openedAt = this.now();
    this.focus = 0;
    this.root.hidden = false;
    this.root.dataset.who = who;
    this.deps.onOpenChange(true);
    const present = this.present();
    this.render();
    if (!present) {
      const friends = this.deps.friends;
      const active = friends.active();
      const offer = friends.offer(who);
      const lines = FRIEND_LINES[who];
      this.say(active?.who === who ? (active.ready ? lines.card : active.job.say) : offer ? offer.say : lines.resting);
    }
    this.root.focus();
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.justGiven = false;
    this.root.hidden = true;
    this.box.replaceChildren();
    this.deps.onOpenChange(false);
  }

  private say(text: string): void {
    this.lastLine = text;
    this.deps.say(this.who_, text);
  }

  /** A best friend's present, given now or said to be waiting. True when something was said. */
  private present(): boolean {
    const state = this.deps.friends.present(this.who_);
    if (!state) return false;
    if (state === 'given') {
      this.deps.changed();
      this.deps.sfx?.gift();
      this.justGiven = true;
    }
    this.say(FRIEND_LINES[this.who_][state === 'given' ? 'present' : 'waiting']);
    return true;
  }

  private press(key: string, act: () => void): void {
    if (!this.open_ || !this.allow(key, this.now())) return;
    this.deps.sfx?.tap();
    act();
  }

  private accept(): void {
    if (!this.deps.friends.accept(this.who_)) return;
    this.acceptedAt = this.now();
    this.deps.changed();
    this.say(FRIEND_LINES[this.who_].accepted);
    this.render();
  }

  private finish(): void {
    if (this.now() - this.acceptedAt < ACCEPT_SETTLE_MS) return; // the end of a double tap on the first tick
    if (this.deps.friends.finish(this.who_) !== 'done') {
      this.deps.sfx?.nudge();
      this.say(FRIEND_LINES[this.who_].notYet);
      return;
    }
    this.deps.changed();
    this.deps.sfx?.gift();
    if (!this.present()) this.say(FRIEND_LINES[this.who_].done);
    this.render();
  }

  private another(): void {
    if (!this.deps.friends.another(this.who_)) return;
    this.deps.changed();
    const offer = this.deps.friends.offer(this.who_);
    if (offer) this.say(offer.say);
    this.render();
  }

  private share(food: ItemId): void {
    const result = this.deps.friends.share(this.who_, food);
    if (result === 'thanks') this.say(FRIEND_LINES[this.who_].thanks);
    else {
      this.deps.changed();
      this.deps.sfx?.gift();
      if (!this.present()) this.say(FRIEND_LINES[this.who_].favourite);
    }
    this.render();
  }

  private hearts(): HTMLElement {
    const n = this.deps.friends.hearts(this.who_);
    const row = el('div', 'vcard-hearts');
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', `${n} of ${MAX_HEARTS} hearts`);
    for (let i = 0; i < MAX_HEARTS; i++) row.appendChild(el('i', i < n ? 'heart full' : 'heart'));
    return row;
  }

  private tick(label: string, ready: boolean, act: () => void): HTMLButtonElement {
    const tick = button(`vcard-tick${ready ? '' : ' waiting'}`, label, '✔');
    tick.addEventListener('click', () => this.press('tick', act));
    return tick;
  }

  private jobPanel(): HTMLElement {
    const panel = el('div', 'vcard-job');
    const { friends, iconFor } = this.deps;
    const active = friends.active();
    if (active?.who === this.who_) {
      const what = button('vcard-what', jobLabel(active.job));
      const count = el('span', 'vcard-progress');
      count.append(countPicture(active.have), el('span', 'vcard-of', '/'), countPicture(active.job.n));
      what.append(jobPicture(active.job, iconFor), count);
      what.addEventListener('click', () => this.press('what', () => this.say(active.job.say)));
      const other = button('vcard-another', 'Another job');
      other.appendChild(svgPicture(controlIcons.again, 'vcard-icon'));
      other.addEventListener('click', () => this.press('another', () => this.another()));
      panel.append(what, this.tick('Finished', active.ready, () => this.finish()), other);
      return panel;
    }
    const offer = friends.offer(this.who_);
    if (!offer) {
      const rest = el('span', 'vcard-rest', '💤');
      rest.setAttribute('role', 'img');
      rest.setAttribute('aria-label', 'Resting');
      panel.appendChild(rest);
      return panel;
    }
    const what = button('vcard-what', jobLabel(offer));
    what.append(jobPicture(offer, iconFor), countPicture(offer.n));
    what.addEventListener('click', () => this.press('what', () => this.say(offer.say)));
    panel.append(what, this.tick('Yes', true, () => this.accept()));
    return panel;
  }

  private render(): void {
    const inside = this.root.contains(document.activeElement);
    const who = this.who_;
    const def = VILLAGERS.find(v => v.id === who)!;
    const head = el('div', 'vcard-head');
    const face = button('vcard-face', def.name);
    const img = document.createElement('img');
    img.src = this.deps.portrait(who);
    img.alt = '';
    img.draggable = false;
    face.appendChild(img);
    face.addEventListener('click', () => this.press('speak', () => this.repeat()));
    head.append(face, this.hearts());

    const actions = el('div', 'vcard-actions');
    const food = this.deps.friends.foodFor(who, this.deps.selected());
    if (food !== null) {
      const share = button('vcard-food', `Share ${stackName(food)}`);
      share.dataset.food = String(food);
      share.append(stackPicture(food, this.deps.iconFor, 'vcard-pic'), el('span', 'vcard-mini', '♥'));
      share.addEventListener('click', () => this.press('food', () => this.share(food)));
      actions.appendChild(share);
    }
    const shop = SHOP_IDS.find(s => s === who);
    if (shop) {
      const go = button('vcard-shop', 'Shop');
      go.appendChild(svgPicture(itemIcons[ItemId.Coin], 'vcard-pic'));
      go.addEventListener('click', () => this.press('shop', () => { this.close(); this.deps.openShop(shop); }));
      actions.appendChild(go);
    }
    const speak = button('vcard-speak', 'Hear again', '🔊');
    speak.addEventListener('click', () => this.press('speak', () => this.repeat()));
    actions.appendChild(speak);

    const close = button('vcard-close', 'Close', '✖');
    close.addEventListener('click', () => this.close());
    this.box.replaceChildren(head);
    // The present: in his bag just now, or waiting for room.
    const waiting = this.deps.friends.bestFriend(who) && !this.deps.friends.state.gifts[who];
    if (waiting || this.justGiven) {
      const { id, n } = PRESENTS[who];
      const gift = el('div', `vcard-present${waiting ? ' waiting' : ''}`);
      gift.setAttribute('role', 'img');
      gift.setAttribute('aria-label', `Present: ${n} ${stackName(id)}${waiting ? ', waiting' : ''}`);
      gift.append(el('span', 'vcard-gift', '🎁'), stackPicture(id, this.deps.iconFor, 'vcard-pic'), countPicture(n));
      this.box.appendChild(gift);
    }
    this.box.append(this.jobPanel(), actions, close);
    // The button he pressed has gone: keep the keyboard (Escape) inside the card.
    if (inside && !this.root.contains(document.activeElement)) this.root.focus({ preventScroll: true });
    this.refreshFocus();
  }

  private repeat(): void {
    if (this.lastLine) this.deps.say(this.who_, this.lastLine);
  }

  // ---- the controller ----

  private targets(): HTMLElement[] {
    const order = ['.vcard-tick', '.vcard-food', '.vcard-shop', '.vcard-what', '.vcard-another', '.vcard-speak', '.vcard-close'];
    return order.flatMap(s => [...this.root.querySelectorAll<HTMLElement>(s)]);
  }

  private refreshFocus(): void {
    const t = this.targets();
    this.focus = Math.max(0, Math.min(t.length - 1, this.focus));
    t.forEach((e, i) => e.classList.toggle('focus', this.padUsed && i === this.focus));
    if (this.padUsed) t[this.focus]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  /** As the shop's screen: the stick moves, collect chooses, place closes. */
  padInput(stick: [number, number], pressed: Action[]): void {
    const dx = stick[0] > 0.5 ? 1 : stick[0] < -0.5 ? -1 : 0;
    const dy = stick[1] > 0.5 ? 1 : stick[1] < -0.5 ? -1 : 0;
    for (const step of [dx !== this.padX ? dx : 0, dy !== this.padY ? dy : 0]) {
      if (step === 0) continue;
      const n = this.targets().length;
      this.padUsed = true;
      this.focus = (this.focus + step + n) % n;
      this.deps.sfx?.tap();
      this.refreshFocus();
    }
    this.padX = dx;
    this.padY = dy;
    for (const a of pressed) {
      if (a === 'collect') this.targets()[this.focus]?.click();
      else if (a === 'place') this.close();
    }
  }
}
