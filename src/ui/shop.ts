import { ItemId, stackName, type StackId } from '../core/items';
import { SHOPS, type Deal, type ShopId } from '../core/shops';
import { SHOP_GIFT_LINE, SHOP_LINES, needLine, payLine, priceLine } from '../content/shopWords';
import { VILLAGERS } from '../content/villagers';
import type { Action } from '../input/mapping';
import { createDebouncer } from '../input/tap';
import { COIN, buy, sell, sellable, type Purse, type ShopResult } from '../game/shopTrade';
import { controlIcons, itemIcons, symbolIcon } from './icons';
import { stackPicture, svgPicture } from './picture';
import { GHOST_CLICK_MS, countPicture } from './wizard';

/**
 * A shopkeeper's screen, built like the wizard's trade screen: big picture cards, the price as a
 * digit with dots, his coins at the top, a buy side and a sell side shown by pictures. One tap
 * picks a card and says it; the big tick does the trade. Nothing can be lost: a trade that cannot
 * happen changes nothing and the shopkeeper says why, kindly.
 */
export interface ShopDeps {
  inventory: Purse;
  /** Called at once after every trade. */
  save(): void;
  /** Atlas icon for a block id. */
  iconFor(id: StackId): string;
  say(shop: ShopId, text: string): void;
  /** A trade has just happened (before the save), for the first trade's heart. */
  traded?(shop: ShopId): void;
  /** Pauses the game while open. */
  onOpenChange(open: boolean): void;
  sfx?: { tap(): void; gift(): void; nudge(): void };
  now?: () => number;
}

export type Side = 'buy' | 'sell';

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
const coin = (): HTMLElement => svgPicture(itemIcons[ItemId.Coin], 'shop-coin');
const priceRow = (n: number): HTMLElement => {
  const row = el('span', 'shop-price');
  row.append(coin(), countPicture(n));
  return row;
};

const PICK_SETTLE_MS = 700;

export class ShopScreen {
  private readonly root = el('div', 'shop-screen');
  private readonly keeper = button('shop-keeper', 'Shopkeeper');
  private readonly tabs: Record<Side, HTMLButtonElement> = { buy: button('shop-tab', 'Buy'), sell: button('shop-tab', 'Sell') };
  private readonly coins = el('span', 'shop-coins');
  private readonly body = el('div', 'shop-body');
  private readonly bar = el('div', 'shop-bar');
  private shop_: ShopId = 'bramble';
  private side_: Side = 'buy';
  private open_ = false;
  private picked: Deal | null = null;
  private pickedAt = -Infinity;
  private short = 0;
  private lastLine = '';
  private openedAt = -Infinity;
  private readonly allow = createDebouncer(150);
  private focus = 0;
  private padX = 0;
  private padY = 0;
  private padUsed = false;

  constructor(host: HTMLElement, private readonly deps: ShopDeps) {
    this.root.hidden = true;
    this.root.tabIndex = -1;
    this.root.addEventListener('keydown', e => {
      if ((e as KeyboardEvent).key === 'Escape') { e.preventDefault(); this.close(); }
    });
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'])
      this.root.addEventListener(type, e => e.stopPropagation());
    // The tap on the shopkeeper that opens the screen is followed by the browser's own click: never a choice.
    this.root.addEventListener('click', e => {
      if (this.now() - this.openedAt < GHOST_CLICK_MS) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    for (const side of ['buy', 'sell'] as const) {
      const tab = this.tabs[side];
      tab.dataset.side = side;
      const pictures = [coin(), svgPicture(controlIcons.arrowRight, 'shop-arrow'), svgPicture(controlIcons.backpack, 'shop-bag')];
      tab.append(...(side === 'buy' ? pictures : [pictures[2], pictures[1], pictures[0]]));
      tab.addEventListener('click', () => this.side(side));
    }
    const speak = button('shop-speak', 'Hear again', '🔊');
    speak.addEventListener('click', () => this.repeat());
    this.keeper.addEventListener('click', () => this.repeat());
    const head = el('div', 'shop-head');
    head.append(this.keeper, this.tabs.buy, this.tabs.sell, speak, this.coins);
    const close = button('shop-close', 'Close', '✖');
    close.addEventListener('click', () => this.close());
    this.root.append(head, this.body, this.bar, close);
    host.appendChild(this.root);
  }

  get isOpen(): boolean { return this.open_; }
  get shop(): ShopId { return this.shop_; }
  get currentSide(): Side { return this.side_; }
  get element(): HTMLElement { return this.root; }

  private now(): number { return this.deps.now ? this.deps.now() : performance.now(); }

  /** `gift`: Bramble has just given him coins, and says so instead of asking. */
  open(shop: ShopId, gift = false): void {
    if (this.open_) return;
    this.open_ = true;
    this.shop_ = shop;
    this.openedAt = this.now();
    this.root.hidden = false;
    this.root.dataset.shop = shop;
    const def = VILLAGERS.find(v => v.id === shop)!;
    const svg = symbolIcon(def.icon);
    this.keeper.replaceChildren(svg ? svgPicture(svg, 'shop-face') : el('span', 'shop-face', def.icon));
    this.keeper.setAttribute('aria-label', def.name);
    this.focus = 0;
    this.deps.onOpenChange(true);
    // The side he can use comes first: buying if he can pay for anything, else selling if he has something.
    const cheapest = Math.min(...SHOPS[shop].sells.map(d => d.price));
    const canSell = sellable(this.deps.inventory, shop).length > 0;
    this.show(this.deps.inventory.count(COIN) < cheapest && canSell ? 'sell' : 'buy');
    if (gift) this.say(SHOP_GIFT_LINE); else this.ask();
    this.root.focus();
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.root.hidden = true;
    this.picked = null;
    this.body.replaceChildren();
    this.bar.replaceChildren();
    this.deps.onOpenChange(false);
  }

  /** A side tab: its cards and its question. */
  side(side: Side): void {
    if (!this.open_ || !this.allow(`side${side}`, this.now())) return;
    this.deps.sfx?.tap();
    this.show(side);
    this.ask();
  }

  private show(side: Side): void {
    this.side_ = side;
    this.picked = null;
    this.short = 0;
    for (const s of ['buy', 'sell'] as const) this.tabs[s].classList.toggle('on', s === side);
    this.render();
  }

  private ask(): void {
    const lines = SHOP_LINES[this.shop_];
    if (this.side_ === 'buy') this.say(lines.buyAsk);
    else this.say(sellable(this.deps.inventory, this.shop_).length > 0 ? lines.sellAsk : lines.sellNone);
  }

  private say(text: string): void {
    this.lastLine = text;
    this.deps.say(this.shop_, text);
  }

  private repeat(): void {
    if (this.open_ && this.lastLine) this.deps.say(this.shop_, this.lastLine);
  }

  private deals(): Deal[] {
    return this.side_ === 'buy' ? SHOPS[this.shop_].sells : sellable(this.deps.inventory, this.shop_);
  }

  /** One tap picks a card and says it. Nothing is traded yet. */
  pick(id: StackId): void {
    if (!this.open_ || !this.allow(`card${id}`, this.now())) return;
    const deal = this.deals().find(d => d.id === id);
    if (!deal) return;
    this.deps.sfx?.tap();
    this.picked = deal;
    this.pickedAt = this.now();
    this.short = 0;
    this.say(this.side_ === 'buy' ? priceLine(deal) : payLine(deal));
    this.render();
  }

  /** The big tick: the trade, all or nothing. A quick double press that picked the card never pays as well. */
  confirm(): void {
    const deal = this.picked;
    if (!this.open_ || !deal || this.now() - this.pickedAt < PICK_SETTLE_MS || !this.allow('tick', this.now())) return;
    const lines = SHOP_LINES[this.shop_];
    const r: ShopResult = this.side_ === 'buy' ? buy(this.deps.inventory, deal) : sell(this.deps.inventory, deal);
    if (r.ok) {
      this.deps.traded?.(this.shop_);
      this.deps.save();
      this.deps.sfx?.gift();
      this.say(this.side_ === 'buy' ? lines.bought : lines.sold);
      this.picked = null;
      this.short = 0;
      this.render();
      this.coins.classList.remove('pulse');
      void this.coins.offsetWidth;
      this.coins.classList.add('pulse');
      return;
    }
    this.deps.sfx?.nudge();
    this.short = r.why === 'needCoins' ? r.short : 0;
    this.say(r.why === 'needCoins' ? needLine(r.short) : r.why === 'coinsFull' ? lines.coinsFull : r.why === 'bagFull' ? lines.bagFull : lines.sellNone);
    this.render();
    this.bar.classList.remove('wobble');
    void this.bar.offsetWidth;
    this.bar.classList.add('wobble');
  }

  private goods(deal: Deal, cls: string): HTMLElement {
    const wrap = el('span', cls);
    wrap.appendChild(stackPicture(deal.id, this.deps.iconFor, 'shop-pic'));
    if (deal.n > 1) {
      const many = el('span', 'shop-many');
      many.append(el('span', 'shop-times', '×'), countPicture(deal.n));
      wrap.appendChild(many);
    }
    return wrap;
  }

  private render(): void {
    const focused = document.activeElement;
    const inside = focused instanceof HTMLElement && this.root.contains(focused);
    const keep = inside ? focused.dataset.id : undefined;
    this.coins.replaceChildren(coin(), countPicture(this.deps.inventory.count(COIN)));
    const deals = this.deals();
    if (deals.length === 0) {
      const empty = el('div', 'shop-empty');
      empty.setAttribute('role', 'img');
      empty.setAttribute('aria-label', 'Nothing to sell yet');
      empty.appendChild(svgPicture(controlIcons.backpack, 'shop-empty-bag'));
      this.body.replaceChildren(empty);
    } else {
      const grid = el('div', 'shop-grid');
      for (const deal of deals) {
        const card = button(`shop-card${this.picked?.id === deal.id ? ' picked' : ''}`, stackName(deal.id));
        card.dataset.id = String(deal.id);
        card.setAttribute('aria-pressed', String(this.picked?.id === deal.id));
        card.append(this.goods(deal, 'shop-goods'), priceRow(deal.price));
        card.addEventListener('click', () => this.pick(deal.id));
        grid.appendChild(card);
      }
      this.body.replaceChildren(grid);
    }
    this.renderBar();
    if (keep !== undefined) {
      const next = this.body.querySelector<HTMLElement>(`[data-id="${keep}"]`) ?? this.body.querySelector<HTMLElement>('.shop-card');
      next?.focus({ preventScroll: true });
    }
    // The tick he pressed has gone: keep the keyboard (Escape) inside the shop.
    if (inside && !this.root.contains(document.activeElement)) this.root.focus({ preventScroll: true });
    this.refreshFocus();
  }

  /** The picked deal and its tick; if he is short, how many more coins he needs. */
  private renderBar(): void {
    this.bar.replaceChildren();
    const deal = this.picked;
    this.bar.classList.toggle('empty', !deal);
    if (!deal) return;
    const swap = el('span', 'shop-swap');
    const arrow = svgPicture(controlIcons.arrowRight, 'shop-arrow');
    if (this.side_ === 'buy') swap.append(priceRow(deal.price), arrow, this.goods(deal, 'shop-goods'));
    else swap.append(this.goods(deal, 'shop-goods'), arrow, priceRow(deal.price));
    this.bar.appendChild(swap);
    if (this.short > 0) {
      const short = el('span', 'shop-short');
      short.setAttribute('role', 'status');
      short.append(el('span', 'shop-plus', '+'), priceRow(this.short));
      this.bar.appendChild(short);
    }
    const tick = button('shop-tick', 'Yes', '✔');
    tick.addEventListener('click', () => this.confirm());
    this.bar.appendChild(tick);
  }

  // ---- the controller ----

  private targets(): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>('.shop-card, .shop-tick, .shop-tab, .shop-speak, .shop-close')]
      // Cards first, so the pad starts on something to choose.
      .sort((a, b) => Number(!a.classList.contains('shop-card')) - Number(!b.classList.contains('shop-card')));
  }

  private refreshFocus(): void {
    const t = this.targets();
    this.focus = Math.max(0, Math.min(t.length - 1, this.focus));
    t.forEach((e, i) => e.classList.toggle('focus', this.padUsed && i === this.focus));
    if (this.padUsed) t[this.focus]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  padMove(step: number): void {
    const n = this.targets().length;
    this.padUsed = true;
    this.focus = (this.focus + step + n) % n;
    this.deps.sfx?.tap();
    this.refreshFocus();
  }

  /** As the wizard's screen: the stick moves (edge-triggered), collect chooses, place closes. */
  padInput(stick: [number, number], pressed: Action[]): void {
    const dx = stick[0] > 0.5 ? 1 : stick[0] < -0.5 ? -1 : 0;
    const dy = stick[1] > 0.5 ? 1 : stick[1] < -0.5 ? -1 : 0;
    if (dx !== 0 && dx !== this.padX) this.padMove(dx);
    if (dy !== 0 && dy !== this.padY) this.padMove(dy);
    this.padX = dx;
    this.padY = dy;
    for (const a of pressed) {
      if (a === 'collect') {
        const target = this.targets()[this.focus];
        const picking = target?.classList.contains('shop-card') === true;
        target?.click();
        // Straight on to the tick once a card is picked.
        if (picking && this.picked) {
          this.focus = this.targets().findIndex(e => e.classList.contains('shop-tick'));
          this.refreshFocus();
        }
      } else if (a === 'place') this.close();
    }
  }
}
