import { levelFor, makeTrackPuzzle, type NumberPuzzle, type Puzzle, type PuzzleTrack, type Sym, type Thing } from '../core/puzzles';
import { ItemId } from '../core/items';
import { BLOCKS, type BlockId } from '../core/blocks';
import { BONES_PER_SKELETON, SKELETONS } from '../core/dino';
import { CHOOSE_GAME, questionParts, type WizardKey } from '../content/wizard';
import type { Picture } from '../content/wizardWords';
import type { Action } from '../input/mapping';
import { createDebouncer } from '../input/tap';
import { PuzzleSession, type HintLevel } from '../game/puzzleSession';
import {
  WIZARD_STOCK, buy, canBuy, claimGift, dinoReward, puzzleReward, recordSolve, trackClean, type Bag, type DinoReward, type WizardStock, type WizardState,
} from '../game/wizardTrade';
import { dinosaurPrompt, coinCards } from './dinoPuzzle';
import { itemIcons } from './icons';
import { svgPicture } from './picture';

/**
 * Orlo's screen: a full-screen overlay like the craft screen. Pictures, digits and dots
 * alongside short reading games, with a voice line for everything and a 🔊 to hear it again. Two tabs: 💎 trade (the welcome gift
 * the first time) and 🧩 puzzles. Nothing on it can be failed or lost: an unaffordable card only
 * gives a soft wobble and a kind word, a wrong card a wobble and "try again", the counting basket is
 * a game on the screen (never his bag), and in the end the wizard helps him through.
 */

/** Every touch target is at least this big (CSS px); the tabs and ✖ are bigger still. */
export const TARGET_MIN_PX = 88;
/** Sizes used by styles.css (the test reads both and checks they agree). */
export const WIZ_PX = { card: 150, tab: 120, close: 96, speak: 96, shelf: 112, option: 132, basketItem: 88 } as const;

const THING_ITEMS: Record<Thing, ItemId> = {
  apple: ItemId.Apple, carrot: ItemId.Carrot, potato: ItemId.Potato, wheat: ItemId.Wheat, egg: ItemId.Egg,
};
/** After a solve, the next puzzle comes after this pause (the hop, the sparkle and the line first). */
export const NEXT_PUZZLE_SECONDS = 2.2;
/** Pip's "you got a magic block" reaction is said at most this often. */
export const GOT_REACTION_SECONDS = 20;
/** Clicks this soon after opening are the opening tap's own echo, never a choice. */
export const GHOST_CLICK_MS = 450;

export interface WizardSpeak {
  line(key: WizardKey): void;
  /** The counting sentence: a `countAsk` lead-in then the stitched numbers and things. */
  countSentence(p: Puzzle): void;
  parts?(parts: string[]): void;
  again(): void;
}

export interface WizardDeps {
  /** Gems and blocks. The real Inventory fits. */
  inventory: Bag;
  state(): WizardState;
  save(): void;
  /** Atlas icon (frame 0) for a block id. */
  iconFor(id: number): string;
  /** Already behind wizardSpeech(): silent while the break bubble is up. */
  speak: WizardSpeak;
  /** Pip's puzzleStuck line, at most once per puzzle. */
  pipNudge(): void;
  /** Pip's gotMagicBlock reaction (the screen limits it to once per 20 s). */
  pipGot?(): void;
  rng: () => number;
  /** Clock in ms (debounce); injectable for tests. */
  now?: () => number;
  /** The wizard hops. */
  celebrate(complete?: boolean): void;
  fossil?: { portrait(): string; bonesChanged(): void; stop(): void };
  /** Pauses the game while open. */
  onOpenChange(open: boolean): void;
  sfx?: { tap(): void; gift(): void; nudge(): void; solved(): void };
  stock?: WizardStock;
}

type Tab = 'trade' | 'puzzle';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const button = (cls: string, text?: string, label?: string): HTMLButtonElement => {
  const b = el('button', cls, text);
  b.type = 'button';
  if (label) b.setAttribute('aria-label', label);
  return b;
};

/** A digit with that many dots under it (at most 20), the way the craft screen shows counts. */
export function countPicture(n: number, cls = 'wiz-count'): HTMLElement {
  const wrap = el('span', cls);
  wrap.append(el('span', 'wiz-digit', String(n)));
  const dots = el('span', 'wiz-dots');
  for (let i = 0; i < Math.min(20, n); i++) dots.appendChild(el('i', ''));
  wrap.appendChild(dots);
  return wrap;
}

/** A shape drawn in CSS (no emoji font needed). `outline` draws the grey silhouette of the shape. */
export function symbolPicture(s: Sym, outline = false, cls = 'wiz-sym'): HTMLElement {
  const e = el('span', `${cls} shape-${s.shape} ${outline ? 'outline' : `col-${s.colour}`}`);
  e.dataset.shape = s.shape;
  if (!outline) e.dataset.colour = s.colour;
  return e;
}

export class WizardScreen {
  private readonly root = el('div', 'wizard-screen');
  private readonly tabs = el('div', 'wiz-tabs');
  private readonly tradeTab = button('wiz-tab', undefined, 'Trade');
  private readonly puzzleTab = button('wiz-tab', '🧩', 'Puzzle');
  private readonly switchDoor = button('wiz-switch', '🚪', 'Change game');
  private readonly gems = el('span', 'wiz-gems');
  private readonly body = el('div', 'wiz-body');
  private open_ = false;
  private tab_: Tab = 'trade';
  private sessionNow: PuzzleSession | null = null;
  private track: PuzzleTrack | null = null;
  private readonly recent: Record<PuzzleTrack, Puzzle[]> = { everyday: [], star: [], dino: [] };
  private shownHint: HintLevel = 0;
  private nudged = false;
  private nextIn = 0;
  private sinceGot = Infinity;
  private focus = 0;
  private padX = 0;
  private padY = 0;
  private padUsed = false;
  /** What the controller is on (a tab, a card, a shelf picture...), so a redraw keeps it there. */
  private focusKey: string | null = null;
  private openedAt = -Infinity;
  private readonly allow = createDebouncer(150);
  private readonly stock: WizardStock;
  private readonly portrait = el('img', 'wiz-fossil-portrait');
  private prize: DinoReward | null = null;

  constructor(host: HTMLElement, private readonly deps: WizardDeps) {
    this.stock = deps.stock ?? WIZARD_STOCK;
    this.root.hidden = true;
    this.root.tabIndex = -1;
    this.root.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); this.close(); }
    });
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'])
      this.root.addEventListener(type, e => e.stopPropagation());
    // The tap on Orlo that opens the screen is followed by the browser's own click at the same spot:
    // it must never land on a card (that would choose his gift for him).
    this.root.addEventListener('click', e => {
      if (this.now() - this.openedAt < GHOST_CLICK_MS) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    const head = el('div', 'wiz-head');
    const fossil = deps.fossil;
    const orlo = button('wiz-orlo', fossil ? undefined : '🧙', fossil ? 'Professor Fossil' : 'Orlo');
    if (fossil) {
      this.root.classList.add('fossil-screen');
      this.portrait.alt = '';
      this.portrait.draggable = false;
      orlo.appendChild(this.portrait);
    } else orlo.appendChild(el('span', 'wiz-glim', '✨'));
    orlo.addEventListener('click', () => this.repeat());
    const speak = button('wiz-speak', '🔊', 'Hear again');
    speak.addEventListener('click', () => this.repeat());
    this.switchDoor.addEventListener('click', () => this.showDoors());
    this.tradeTab.append(svgPicture(itemIcons[ItemId.Gem], 'wiz-trade-icon'));
    this.tradeTab.addEventListener('click', () => this.tab('trade'));
    this.puzzleTab.addEventListener('click', () => this.tab('puzzle'));
    this.tradeTab.dataset.tab = 'trade';
    this.puzzleTab.dataset.tab = 'puzzle';
    this.tabs.append(this.tradeTab, this.puzzleTab);
    if (fossil) head.append(orlo, speak);
    else head.append(orlo, this.tabs, speak, this.switchDoor, this.gems);
    const close = button('wiz-close', '✖', 'Close');
    close.addEventListener('click', () => this.close());
    this.root.append(head, this.body, close);
    host.appendChild(this.root);
  }

  get isOpen(): boolean { return this.open_; }
  get currentTab(): Tab { return this.tab_; }
  /** The puzzle being played (debug and tests), or null. */
  get session(): PuzzleSession | null { return this.sessionNow; }
  get element(): HTMLElement { return this.root; }
  /** At the puzzles with none on the go: the doors, or the last one solved and its prize seen. */
  get betweenPuzzles(): boolean {
    return this.open_ && this.tab_ === 'puzzle' && (!this.sessionNow || (this.sessionNow.solved && this.nextIn < 0.7));
  }

  private now(): number { return this.deps.now ? this.deps.now() : performance.now(); }
  private gemCount(): number { return this.deps.inventory.count(this.stock.gem); }

  open(): void {
    if (this.open_) return;
    this.open_ = true;
    this.openedAt = this.now();
    this.root.hidden = false;
    this.deps.onOpenChange(true);
    // The gift is the first thing he sees; with no gem (and the gift had) the puzzles are more use.
    const s = this.deps.state();
    if (this.deps.fossil) {
      if (!this.portrait.src) this.portrait.src = this.deps.fossil.portrait();
      this.track = 'dino';
      this.tab('puzzle', true);
    } else this.tab(s.gift && this.gemCount() === 0 ? 'puzzle' : 'trade', true);
    this.root.focus();
  }

  /** Closing mid-puzzle just drops it: nothing was at stake, so nothing changes. */
  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.root.hidden = true;
    this.track = null;
    this.sessionNow = null;
    this.nextIn = 0;
    this.prize = null;
    if (this.deps.fossil) this.deps.fossil.stop();
    else this.deps.speak.line('bye');
    this.deps.onOpenChange(false);
  }

  tab(t: Tab, force = false): void {
    if (this.deps.fossil && t === 'trade') return;
    if (!this.open_ || (!force && t === this.tab_ && (t === 'trade' || this.sessionNow))) return;
    this.tab_ = t;
    this.focus = 0;
    this.focusKey = null;
    this.tradeTab.classList.toggle('on', t === 'trade');
    this.puzzleTab.classList.toggle('on', t === 'puzzle');
    this.puzzleTab.classList.remove('pulse');
    if (t === 'trade') {
      this.sessionNow = null;
      this.nextIn = 0;
      this.deps.speak.line(this.deps.state().gift ? 'tradeAsk' : 'welcomeGift');
      this.render();
    } else if (this.track) {
      this.newPuzzle();
    } else {
      this.showDoors();
    }
  }

  /** Drives the hint clock. `dt` is 0 while the break bubble is up (and nothing then changes). */
  update(dt: number): void {
    if (!this.open_ || !(dt > 0)) return;
    this.sinceGot += dt;
    if (this.nextIn > 0) {
      this.nextIn -= dt;
      if (this.nextIn <= 0) { this.nextIn = 0; this.newPuzzle(); }
      return;
    }
    const s = this.sessionNow;
    if (!s || s.solved) return;
    const hint = s.hint(), faded = s.faded.size;
    s.update(dt);
    // Redrawn only when something shows differently (a rebuild under his finger would lose the tap).
    if (s.solved || s.hint() !== hint || s.faded.size !== faded) this.afterMove();
  }

  // ---- trade ----

  private renderTrade(): void {
    const s = this.deps.state();
    const grid = el('div', 'wiz-grid');
    this.stock.order.forEach(kind => {
      const card = button('wiz-card');
      card.dataset.kind = String(kind);
      const pic = el('span', 'wiz-block');
      const img = el('img', 'wiz-block-img');
      img.src = this.deps.iconFor(kind);
      img.alt = '';
      img.draggable = false;
      pic.appendChild(img);
      card.appendChild(pic);
      if (!s.gift) {
        card.classList.add('gift', 'can');
        card.appendChild(el('span', 'wiz-gift', '🎁'));
      } else {
        const price = this.stock.price[kind] ?? 1;
        const row = el('span', 'wiz-price');
        row.append(svgPicture(itemIcons[ItemId.Gem], 'wiz-gem'), countPicture(price));
        const bundle = el('span', 'wiz-bundle');
        bundle.append(el('span', 'wiz-times', '×'), countPicture(this.stock.bundle));
        card.append(row, bundle);
        if (canBuy(this.deps.inventory, kind, this.stock).ok) card.classList.add('can');
      }
      card.addEventListener('click', () => this.choose(kind, card));
      grid.appendChild(card);
    });
    this.body.replaceChildren(grid);
  }

  /** A card was chosen: the gift, a purchase, or a gentle "not yet". */
  choose(kind: number, card?: HTMLElement): void {
    if (!this.open_ || this.tab_ !== 'trade') return;
    if (!this.allow(`card${kind}`, this.now())) return;
    this.deps.sfx?.tap();
    const w = this.deps.state();
    const target = card ?? this.body.querySelector<HTMLElement>(`[data-kind="${kind}"]`) ?? undefined;
    if (!w.gift) {
      const r = claimGift(this.deps.inventory, kind, w, this.stock);
      if (r.ok) {
        this.deps.save();
        this.gotBlock(kind, target);
        this.deps.speak.line('tradeAsk');
        this.render();
      } else {
        this.wobble(target);
        this.deps.speak.line('bagFull');
      }
      return;
    }
    const r = buy(this.deps.inventory, kind, w, this.stock);
    if (r.ok) {
      this.deps.save();
      this.gotBlock(kind, target);
      this.deps.speak.line('bought');
      this.render();
      return;
    }
    this.wobble(target);
    if (r.why === 'needGem') {
      this.deps.speak.line('needGem');
      this.pulse(this.puzzleTab);
    } else {
      this.deps.speak.line('bagFull');
    }
  }

  // ---- puzzles ----

  private showDoors(): void {
    if (this.deps.fossil) return;
    this.sessionNow = null;
    this.nextIn = 0;
    this.track = null;
    this.render();
    this.deps.speak.parts?.([CHOOSE_GAME]);
  }

  private renderDoors(): void {
    const doors = el('div', 'wiz-doors');
    for (const [track, stars, label] of [['everyday', '★', 'Everyday games'], ['star', '★★★', 'Star games']] as const) {
      const door = button('wiz-door', stars, label);
      door.dataset.track = track;
      door.addEventListener('click', () => {
        const keyboard = document.activeElement === door && !this.padUsed;
        this.track = track;
        this.newPuzzle();
        if (keyboard) this.body.querySelector<HTMLElement>('.wiz-ask')?.focus();
      });
      doors.appendChild(door);
    }
    this.body.replaceChildren(doors);
  }

  private newPuzzle(): void {
    const track = this.track;
    if (!track) return;
    const w = this.deps.state();
    const level = levelFor(trackClean(w, track));
    const [last, beforeLast] = this.recent[track];
    this.play(makeTrackPuzzle(track, level, this.deps.rng, last, beforeLast));
  }

  /** Shows this puzzle now (the generator's next one; debug and layout tests can hand one in). */
  play(p: Puzzle): void {
    if (!this.open_) return;
    if (this.tab_ !== 'puzzle') {
      this.tab_ = 'puzzle';
      this.tradeTab.classList.remove('on');
      this.puzzleTab.classList.add('on');
    }
    this.nextIn = 0;
    this.prize = null;
    const track = this.track ??= 'everyday';
    const recent = this.recent[track];
    recent.unshift(p);
    recent.length = Math.min(2, recent.length);
    this.sessionNow = new PuzzleSession(p);
    this.shownHint = 0;
    this.nudged = false;
    this.focus = 0;
    this.focusKey = null;
    this.render();
    this.sayPuzzle();
  }

  private sayPuzzle(): void {
    const p = this.sessionNow?.puzzle;
    if (!p) return;
    if (p.kind === 'count') this.deps.speak.countSentence(p);
    else if (p.kind === 'pattern' || p.kind === 'match') this.deps.speak.line(p.kind === 'pattern' ? 'patternAsk' : 'matchAsk');
    else this.deps.speak.parts?.(questionParts(p));
  }

  private repeat(): void {
    if (this.tab_ === 'puzzle' && this.sessionNow) this.sayPuzzle();
    else if (this.tab_ === 'puzzle') this.deps.speak.parts?.([CHOOSE_GAME]);
    else this.deps.speak.again();
  }

  /** Pattern and matching: a card is chosen. */
  pick(i: number): void {
    const s = this.sessionNow;
    if (!s || s.solved || !this.allow(`opt${i}`, this.now())) return;
    this.deps.sfx?.tap();
    const r = s.pick(i);
    if (r === 'wrong') {
      this.deps.sfx?.nudge();
      this.deps.speak.line('tryAgain');
      this.afterMove();
      this.wobble(this.body.querySelector<HTMLElement>(`[data-option="${i}"]`) ?? undefined);
      return;
    }
    this.afterMove();
  }

  /** Counting: a picture from the shelf goes into the basket. */
  add(thing: Thing): void {
    const s = this.sessionNow;
    if (!s || s.solved || s.puzzle.kind !== 'count' || !this.allow(`add${thing}`, this.now())) return;
    this.deps.sfx?.tap();
    s.add(thing);
    this.afterMove();
  }

  /** Counting: a picture in the basket goes back to the shelf. */
  take(thing: Thing): void {
    const s = this.sessionNow;
    if (!s || s.solved || s.puzzle.kind !== 'count' || !this.allow(`take${thing}`, this.now())) return;
    this.deps.sfx?.tap();
    s.take(thing);
    this.afterMove();
  }

  /** After any move or tick: hints that just arrived, a solve, and the redraw. */
  private afterMove(): void {
    const s = this.sessionNow;
    if (!s) return;
    if (s.solved) { this.solved(s); return; }
    const h = s.hint();
    if (h > this.shownHint) {
      if (h >= 1 && this.shownHint < 1) this.deps.speak.line('hint1');
      if (h >= 2 && !this.nudged) { this.nudged = true; this.deps.pipNudge(); }
      this.shownHint = h;
    }
    this.render();
  }

  private solved(s: PuzzleSession): void {
    if (this.nextIn > 0) return;
    this.nextIn = NEXT_PUZZLE_SECONDS;
    const w = this.deps.state();
    const track = this.track ?? 'everyday';
    recordSolve(w, s, track);
    const prize = this.prize = track === 'dino' ? dinoReward(this.deps.inventory, w, this.stock) : null;
    const reward = prize ? prize.block : puzzleReward(this.deps.inventory, this.stock, track, w);
    const complete = prize?.bone != null && prize.bone % BONES_PER_SKELETON === 0;
    this.deps.save();
    if (prize?.bone != null) this.deps.fossil?.bonesChanged();
    if (complete) this.nextIn += 1;
    this.deps.celebrate(complete);
    this.deps.sfx?.solved();
    this.deps.speak.line(s.helped ? 'helped' : 'solved');
    this.render();
    this.body.classList.remove('sparkle');
    void this.body.offsetWidth;
    this.body.classList.add('sparkle');
    if (reward) this.gotBlock(reward.kind, this.body.querySelector<HTMLElement>('.wiz-puzzle') ?? undefined);
  }

  private renderPrize(prize: DinoReward): HTMLElement {
    const row = el('div', 'wiz-dino-prize');
    row.setAttribute('role', 'status');
    if (prize.block) {
      const { kind, n } = prize.block;
      const img = el('img', 'wiz-dino-block');
      img.src = this.deps.iconFor(kind);
      img.alt = '';
      row.append(img, el('span', '', `×${n} ${BLOCKS[kind as BlockId].name}`));
    }
    if (prize.bone !== null) {
      const bone = prize.bone;
      const skeleton = SKELETONS[Math.floor((bone - 1) / BONES_PER_SKELETON)];
      const complete = bone % BONES_PER_SKELETON === 0;
      const badge = el('span', 'wiz-dino-bone', complete ? `🦴 ${skeleton} complete! ✨` : `🦴 Bone for the ${skeleton}`);
      badge.classList.toggle('complete', complete);
      row.appendChild(badge);
    }
    return row;
  }

  private renderPuzzle(): void {
    const s = this.sessionNow;
    if (!s) { this.renderDoors(); return; }
    const p = s.puzzle;
    const card = el('div', `wiz-puzzle kind-${p.kind}${s.solved ? ' done' : ''}`);
    const h = s.hint();
    if (p.kind === 'count') {
      const ask = button('wiz-ask');
      for (const want of p.wants) {
        const w = el('span', 'wiz-want');
        w.append(svgPicture(itemIcons[THING_ITEMS[want.thing]], 'wiz-thing'), countPicture(want.n));
        ask.appendChild(w);
      }
      ask.addEventListener('click', () => this.sayPuzzle());
      const basket = el('div', 'wiz-basket');
      basket.appendChild(el('span', 'wiz-basket-icon', '🧺'));
      const items = el('div', 'wiz-basket-items');
      for (const thing of Object.keys(THING_ITEMS) as Thing[]) {
        for (let i = 0; i < s.basket[thing]; i++) {
          const b = button('wiz-item', undefined, `Remove ${thing}`);
          b.append(svgPicture(itemIcons[THING_ITEMS[thing]], 'wiz-object-icon'));
          b.dataset.take = thing;
          b.addEventListener('click', () => this.take(thing));
          items.appendChild(b);
        }
      }
      for (const g of s.ghost()) {
        for (let i = 0; i < g.missing; i++) {
          const ghost = el('span', 'wiz-item ghost');
          ghost.append(svgPicture(itemIcons[THING_ITEMS[g.thing]], 'wiz-object-icon'));
          ghost.dataset.ghost = g.thing;
          items.appendChild(ghost);
        }
      }
      basket.appendChild(items);
      const shelf = el('div', 'wiz-shelf');
      const glow = h >= 1 && !s.solved ? s.nextNeeded() : null;
      for (const thing of p.shelf) {
        const b = button(`wiz-shelf-item${glow === thing ? ' glow' : ''}`, undefined, `Add ${thing}`);
        b.append(svgPicture(itemIcons[THING_ITEMS[thing]], 'wiz-object-icon'));
        b.dataset.add = thing;
        b.addEventListener('click', () => this.add(thing));
        shelf.appendChild(b);
      }
      card.append(ask, basket, shelf);
    } else if (p.kind === 'pattern' || p.kind === 'match') {
      const ask = button('wiz-ask');
      if (p.kind === 'pattern') {
        for (const sym of p.seq) ask.appendChild(symbolPicture(sym));
        ask.appendChild(el('span', 'wiz-sym wiz-q', s.solved ? '' : '?'));
        if (s.solved) ask.lastElementChild!.replaceWith(symbolPicture(p.options[p.answer]!));
      } else {
        ask.appendChild(symbolPicture(p.target, p.mode === 'outline', 'wiz-sym big'));
      }
      ask.addEventListener('click', () => this.sayPuzzle());
      card.append(ask, this.answerCards(s, p.options.map(sym => symbolPicture(sym)), p.answer));
    } else {
      this.renderNewGame(card, s);
    }
    if (this.prize?.block || this.prize?.bone != null) card.appendChild(this.renderPrize(this.prize));
    this.body.replaceChildren(card);
  }

  private answerCards(s: PuzzleSession, faces: HTMLElement[], answer: number): HTMLElement {
    const options = el('div', 'wiz-options');
    faces.forEach((face, i) => {
      const b = button('wiz-option');
      b.dataset.option = String(i);
      if (s.faded.has(i) || s.letters.includes(i)) { b.classList.add('faded'); b.disabled = true; }
      if (s.hint() >= 1 && i === answer) b.classList.add('glow');
      if (s.solved && i === answer) b.classList.add('right');
      b.appendChild(face);
      b.addEventListener('click', () => this.pick(i));
      options.appendChild(b);
    });
    return options;
  }

  private renderNewGame(card: HTMLElement, s: PuzzleSession): void {
    const p = s.puzzle;
    if (p.kind === 'count' || p.kind === 'match' || p.kind === 'pattern') return;
    card.classList.add('wiz-learning-game');
    const ask = button('wiz-ask', undefined, 'Hear the question');
    if (this.deps.fossil && 'display' in p) ask.setAttribute('aria-label', `Hear the question. ${p.display}`);
    const picturePrompt = dinosaurPrompt(p);
    if (picturePrompt) ask.appendChild(picturePrompt);
    else {
      if ('picture' in p && p.picture) ask.appendChild(this.wordPicture(p.picture));
      if ('display' in p) ask.appendChild(el('span', 'wiz-question', p.display));
    }
    if (p.kind === 'spell' || p.kind === 'order') {
      const tiles = el('span', 'wiz-letter-slots');
      const length = p.kind === 'spell' ? p.word.length : p.words.length;
      for (let i = 0; i < length; i++) {
        tiles.appendChild(el('span', 'wiz-letter-slot', p.options[s.letters[i]] ?? ''));
      }
      ask.appendChild(tiles);
    }
    ask.addEventListener('click', () => this.sayPuzzle());
    card.appendChild(ask);
    if ('counters' in p && p.counters) card.appendChild(this.counterButtons(s, p.counters));
    if ('groups' in p && p.groups) card.appendChild(this.objectGroups(p.groups));
    const faces = p.options.map((option, i) => {
      if (p.kind === 'coins') return coinCards(p.coins[i]);
      const face = el('span', 'wiz-answer');
      if (p.kind === 'clock') {
        const { hour, minute } = p.times[i];
        face.appendChild(el('span', 'wiz-digital-time', `${hour}:${String(minute).padStart(2, '0')}`));
      }
      if (typeof option === 'object') {
        if (option.picture) face.appendChild(this.wordPicture(option.picture));
        if (option.text) face.appendChild(el('span', 'wiz-answer-text', option.text));
      } else {
        face.textContent = String(option);
      }
      return face;
    });
    card.appendChild(this.answerCards(s, faces, 'answer' in p ? p.answer : s.nextLetter()));
  }

  private wordPicture(p: Picture): HTMLElement {
    const image = el('span', 'wiz-word-picture', p.image);
    image.setAttribute('role', 'img');
    image.setAttribute('aria-label', p.label);
    return image;
  }

  private counterButtons(s: PuzzleSession, counters: NonNullable<NumberPuzzle['counters']>): HTMLElement {
    const tray = el('div', 'wiz-counter-tray');
    tray.setAttribute('aria-label', counters.subtract ? 'Cross out apples' : 'Add the apples');
    const apples = el('div', 'wiz-fixed-counters');
    const moving = el('div', 'wiz-moving-counters');
    if (!counters.subtract) {
      for (let i = 0; i < counters.first; i++) apples.appendChild(el('span', 'wiz-apple', '🍎'));
    }
    const total = counters.subtract ? counters.first : counters.second;
    for (let i = 0; i < total; i++) {
      const moved = s.moved.has(i);
      const b = button('wiz-counter', '🍎', `Apple ${i + 1}`);
      b.dataset.counter = String(i);
      b.setAttribute('aria-pressed', String(moved));
      b.classList.toggle('moved', moved);
      b.classList.toggle('crossed', counters.subtract && moved);
      b.addEventListener('click', () => {
        if (s !== this.sessionNow || s.solved) return;
        this.deps.sfx?.tap();
        s.toggleCounter(i);
        this.render();
      });
      (counters.subtract || moved ? apples : moving).appendChild(b);
    }
    tray.appendChild(apples);
    if (moving.childElementCount) tray.appendChild(moving);
    return tray;
  }

  private objectGroups(groups: NonNullable<NumberPuzzle['groups']>): HTMLElement {
    const tray = el('div', 'wiz-object-groups');
    tray.setAttribute('role', 'img');
    tray.setAttribute('aria-label', `${groups.count} groups of ${groups.size} apples`);
    for (let k = 0; k < groups.count; k++) {
      const group = el('span', 'wiz-object-group');
      group.setAttribute('aria-hidden', 'true');
      for (let n = 0; n < groups.size; n++) group.appendChild(el('span', 'wiz-group-apple', '🍎'));
      tray.appendChild(group);
    }
    return tray;
  }

  private render(): void {
    const focused = document.activeElement;
    const keyboardTarget = focused instanceof HTMLElement && this.body.contains(focused)
      ? WizardScreen.keyOf(focused) : null;
    this.switchDoor.hidden = this.tab_ !== 'puzzle' || !this.sessionNow;
    if (!this.deps.fossil) this.gems.replaceChildren(svgPicture(itemIcons[ItemId.Gem], 'wiz-gem'), el('span', 'wiz-digit', String(this.gemCount())));
    this.body.classList.remove('sparkle');
    if (this.tab_ === 'trade') this.renderTrade();
    else this.renderPuzzle();
    if (keyboardTarget !== null) {
      const candidates = [...this.body.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      (candidates.find(e => WizardScreen.keyOf(e) === keyboardTarget) ?? candidates[0])?.focus({ preventScroll: true });
    } else if (focused === this.switchDoor && this.switchDoor.hidden) {
      this.body.querySelector<HTMLElement>('.wiz-door')?.focus();
    }
    this.refreshFocus();
  }

  // ---- little animations ----

  private gotBlock(kind: number, from?: HTMLElement): void {
    this.deps.sfx?.gift();
    if (this.sinceGot >= GOT_REACTION_SECONDS) { this.sinceGot = 0; this.deps.pipGot?.(); }
    const fly = el('img', 'wiz-fly');
    fly.src = this.deps.iconFor(kind);
    fly.alt = '';
    const r = from?.getBoundingClientRect();
    if (r) { fly.style.left = `${r.left + r.width / 2 - 40}px`; fly.style.top = `${r.top + r.height / 2 - 40}px`; }
    this.root.appendChild(fly);
    setTimeout(() => fly.remove(), 1000);
  }

  private wobble(e?: HTMLElement): void {
    if (!e) return;
    e.classList.remove('wobble');
    void e.offsetWidth;
    e.classList.add('wobble');
  }

  private pulse(e: HTMLElement): void {
    e.classList.remove('pulse');
    void e.offsetWidth;
    e.classList.add('pulse');
  }

  // ---- the controller ----

  private targets(): HTMLElement[] {
    const targets = [...this.root.querySelectorAll<HTMLElement>(
      '.wiz-tab, .wiz-card, .wiz-shelf-item, .wiz-item:not(.ghost), .wiz-option:not(.faded), .wiz-door, .wiz-counter, .wiz-close',
    )];
    if (this.tab_ === 'puzzle') {
      targets.push(this.root.querySelector<HTMLElement>('.wiz-speak')!);
      if (!this.switchDoor.hidden) targets.push(this.switchDoor);
    }
    return targets;
  }

  /** A stable name for a target, so the focus survives a redraw (a new basket item or a faded card moves the order). */
  private static keyOf(e: HTMLElement): string {
    const d = e.dataset;
    if (d.track) return `track:${d.track}`;
    if (d.counter !== undefined) return `counter:${d.counter}`;
    if (e.classList.contains('wiz-speak')) return 'speak';
    if (e.classList.contains('wiz-switch')) return 'switch';
    if (e.classList.contains('wiz-ask')) return 'ask';
    if (d.tab) return `tab:${d.tab}`;
    if (d.kind) return `kind:${d.kind}`;
    if (d.add) return `add:${d.add}`;
    if (d.take) return `take:${d.take}`;
    if (d.option) return `option:${d.option}`;
    return e.className.includes('wiz-close') ? 'close' : '';
  }

  private refreshFocus(): void {
    const t = this.targets();
    if (t.length === 0) return;
    if (this.focusKey) {
      const i = t.findIndex(e => WizardScreen.keyOf(e) === this.focusKey);
      if (i >= 0) this.focus = i;
    }
    this.focus = Math.max(0, Math.min(t.length - 1, this.focus));
    this.focusKey = WizardScreen.keyOf(t[this.focus]) || null;
    // The ring only shows once the controller is used, so it never looks like a second chosen tab.
    t.forEach((e, i) => e.classList.toggle('focus', this.padUsed && i === this.focus));
    // The puzzle can be taller than a small screen: what the controller is on is always in view.
    if (this.padUsed) t[this.focus].scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  padMove(dx: number, dy: number): void {
    const t = this.targets();
    if (t.length === 0) return;
    this.padUsed = true;
    const step = dx + dy * (this.tab_ === 'trade' ? 4 : 1);
    this.focus = (this.focus + step + t.length * 4) % t.length;
    this.focusKey = null; // the move itself decides where the focus is
    this.deps.sfx?.tap();
    this.refreshFocus();
  }

  padSelect(): void {
    this.targets()[this.focus]?.click();
  }

  /** Pad routing while open, like the craft screen: the stick moves (edge-triggered), collect chooses, place closes. */
  padInput(stick: [number, number], pressed: Action[]): void {
    const dx = stick[0] > 0.5 ? 1 : stick[0] < -0.5 ? -1 : 0;
    const dy = stick[1] > 0.5 ? 1 : stick[1] < -0.5 ? -1 : 0;
    if (dx !== 0 && dx !== this.padX) this.padMove(dx, 0);
    if (dy !== 0 && dy !== this.padY) this.padMove(0, dy);
    this.padX = dx;
    this.padY = dy;
    for (const a of pressed) {
      if (a === 'collect') this.padSelect();
      else if (a === 'place') this.close();
    }
  }
}
