import { ITEMS, isItemId, stackName, type StackId } from '../core/items';
import type { Action } from '../input/mapping';
import { createDebouncer } from '../input/tap';
import { stackPicture, svgPicture } from './picture';
import { controlIcons } from './icons';
import { factFor, factSpeech } from '../content/facts';

/** Counts up to this many are also drawn as dots (a picture of the number for a child who cannot read yet). */
export const MAX_DOTS = 20;

export interface BagDeps {
  stacks(): Array<{ id: StackId; count: number }>;
  iconFor(id: StackId): string;
  select(id: StackId): void;
  onOpenChange(open: boolean): void;
  /** The stack that is selected now, to ring it in the tray. */
  current?(): StackId | 'hand';
  /** His own way to change character: his picture, which opens the choices. */
  hero?: { portrait(): string; change(): void };
  /** Who walks with him: the companion's picture beside his own, which opens those choices. */
  companion?: { portrait(): string; change(): void };
  /** Pip reading a fact card aloud. `stop` is given the same text, so it only cuts that line (never the break reminder). */
  speech?: { say(text: string): void; stop(text: string): void };
  /** Clock in ms; injectable for tests. */
  now?: () => number;
}

/**
 * The bag tray (spec Task 14): every stack he holds as a big picture with its digit and, up to 20,
 * dots. Choosing one selects it and closes the tray. It pauses the game like the craft screen and
 * works with the pad. Nothing needs reading.
 */
export class BagTray {
  private readonly el = document.createElement('div');
  private readonly grid = document.createElement('div');
  private readonly closeButton = document.createElement('button');
  private returnFocus: HTMLElement | null = null;
  /** His picture and his companion's, in that order: each opens its own choices. */
  private readonly portraits: Array<{ button: HTMLButtonElement; who: NonNullable<BagDeps['hero']> }> = [];
  private readonly findButton = document.createElement('button');
  private readonly shell = document.createElement('div');
  private readonly card = document.createElement('section');
  private readonly cardPic = document.createElement('div');
  private readonly cardName = document.createElement('h2');
  private readonly cardText = document.createElement('p');
  private readonly cardBack = document.createElement('button');
  private readonly cardNext = document.createElement('button');
  private readonly cardSpeak = document.createElement('button');
  private readonly cardClose = document.createElement('button');
  private cardIndex = -1; // -1: the card is not showing
  private spoken = '';
  private open_ = false;
  private focus = 0;
  private padX = 0;
  private readonly allow = createDebouncer(150);

  constructor(root: HTMLElement, private readonly deps: BagDeps) {
    this.el.className = 'bag-tray';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Backpack');
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'])
      this.el.addEventListener(type, e => e.stopPropagation());
    this.grid.className = 'bag-grid';
    const close = this.closeButton;
    close.type = 'button';
    close.className = 'bag-close';
    close.textContent = '✖';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => this.close());
    const header = document.createElement('header');
    header.className = 'bag-header';
    header.append(svgPicture(controlIcons.backpack, 'backpack-picture'), close);
    for (const [who, className, label] of [
      [deps.hero, 'bag-hero', 'Change character'], [deps.companion, 'bag-companion', 'Change companion'],
    ] as const) {
      if (!who) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = className;
      button.setAttribute('aria-label', label);
      const picture = document.createElement('img');
      picture.alt = '';
      picture.draggable = false;
      button.append(picture);
      button.addEventListener('click', () => this.change(who));
      this.portraits.push({ button, who });
    }
    header.prepend(...this.portraits.map(p => p.button));
    const find = this.findButton;
    find.type = 'button';
    find.className = 'bag-find';
    find.setAttribute('aria-label', 'Find out');
    find.append(svgPicture(controlIcons.magnifier, 'find-picture'));
    find.addEventListener('click', () => this.openCard());
    header.append(find);
    const shell = this.shell;
    shell.className = 'bag-shell';
    shell.append(header, this.grid);
    this.buildCard();
    this.el.append(shell, this.card);
    this.el.addEventListener('keydown', e => {
      if (this.cardIndex >= 0) {
        if (e.key === 'Escape') this.closeCard();
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') this.cardMove(e.key === 'ArrowLeft' ? -1 : 1);
        else return;
      } else if (e.key === 'Escape') this.close();
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') this.padMove(e.key === 'ArrowLeft' ? -1 : 1);
      else return;
      e.preventDefault();
    });
    root.appendChild(this.el);
  }

  get isOpen(): boolean {
    return this.open_;
  }

  open(): void {
    if (this.open_) return;
    this.returnFocus = document.activeElement as HTMLElement | null;
    this.open_ = true;
    this.padX = 0;
    const stacks = this.deps.stacks();
    const cur = this.deps.current?.();
    this.focus = Math.max(0, stacks.findIndex(s => s.id === cur));
    this.el.hidden = false;
    for (const { button, who } of this.portraits) button.querySelector('img')!.src = who.portrait();
    this.render();
    if (stacks.length === 0) this.closeButton.focus();
    this.deps.onOpenChange(true);
  }

  close(): void {
    if (!this.open_) return;
    this.closeCard(false);
    this.open_ = false;
    this.el.hidden = true;
    this.deps.onOpenChange(false);
    this.returnFocus?.focus({ preventScroll: true });
  }

  /** Moves the pad highlight by dx (-1 or 1), wrapping round. */
  padMove(dx: number): void {
    // The pictures are more stops after the last stack.
    const n = this.deps.stacks().length + this.portraits.length;
    if (n === 0 || dx === 0) return;
    this.focus = (this.focus + Math.sign(dx) + n) % n;
    this.refreshFocus();
  }

  /** Chooses the highlighted stack. */
  padSelect(): void {
    const stack = this.deps.stacks()[this.focus];
    if (stack) this.choose(stack.id, 'bag:pad');
    else {
      const picture = this.portraits[this.focus - this.deps.stacks().length];
      if (picture) this.change(picture.who);
    }
  }

  private change(who: NonNullable<BagDeps['hero']>): void {
    this.close();
    who.change();
  }

  /**
   * Pad routing while open: left/right move (edge-triggered), collect chooses, place closes.
   * On a fact card the stick goes through the cards, collect says it again and place goes back.
   */
  padInput(stick: [number, number], pressed: Action[]): void {
    const dir = stick[0] > 0.5 ? 1 : stick[0] < -0.5 ? -1 : 0;
    const onCard = this.cardIndex >= 0;
    if (dir !== 0 && dir !== this.padX) { if (onCard) this.cardMove(dir); else this.padMove(dir); }
    this.padX = dir;
    for (const a of pressed) {
      if (this.cardIndex < 0 && onCard) break; // the card closed under us: this press already did its job
      if (this.cardIndex >= 0) {
        if (a === 'collect') this.cardSay();
        else if (a === 'place') this.closeCard();
      } else if (a === 'collect') this.padSelect();
      else if (a === 'place') this.close();
    }
  }

  get cardOpen(): boolean {
    return this.cardIndex >= 0;
  }

  private buildCard(): void {
    const card = this.card;
    card.className = 'fact-card';
    card.hidden = true;
    card.setAttribute('aria-label', 'Find out');
    this.cardPic.className = 'fact-pic-wrap';
    this.cardName.className = 'fact-name';
    this.cardText.className = 'fact-text';
    const make = (b: HTMLButtonElement, cls: string, label: string, icon: string | null, on: () => void): void => {
      b.type = 'button';
      b.className = `fact-btn ${cls}`;
      b.setAttribute('aria-label', label);
      if (icon) b.append(svgPicture(icon, 'fact-icon')); else b.textContent = '✖';
      b.addEventListener('click', on);
    };
    make(this.cardBack, 'fact-back', 'Back', controlIcons.arrowLeft, () => this.cardMove(-1));
    make(this.cardNext, 'fact-next', 'Next', controlIcons.arrowRight, () => this.cardMove(1));
    make(this.cardSpeak, 'fact-speak', 'Hear again', controlIcons.speaker, () => this.cardSay());
    make(this.cardClose, 'fact-close', 'Close', null, () => this.closeCard());
    const words = document.createElement('div');
    words.className = 'fact-words';
    words.append(this.cardName, this.cardText);
    const bar = document.createElement('div');
    bar.className = 'fact-bar';
    bar.append(this.cardBack, this.cardSpeak, this.cardNext);
    card.append(this.cardPic, words, bar, this.cardClose);
  }

  /** Shows the card for what he holds now (his first stack if his hand is selected). */
  openCard(): void {
    const stacks = this.deps.stacks();
    if (!this.open_ || stacks.length === 0) return;
    const cur = this.deps.current?.();
    this.cardIndex = Math.max(0, stacks.findIndex(s => s.id === cur));
    this.shell.hidden = true;
    this.card.hidden = false;
    this.showCard();
    this.cardSpeak.focus({ preventScroll: true });
  }

  private closeCard(refocus = true): void {
    if (this.cardIndex < 0) return;
    this.stopSpeech();
    this.cardIndex = -1;
    this.card.hidden = true;
    this.shell.hidden = false;
    if (refocus) this.findButton.focus({ preventScroll: true });
  }

  private cardMove(dx: number): void {
    const n = this.deps.stacks().length;
    if (n < 2 || this.cardIndex < 0) return;
    this.stopSpeech();
    this.cardIndex = (this.cardIndex + Math.sign(dx) + n) % n;
    this.showCard();
  }

  private showCard(): void {
    const stacks = this.deps.stacks();
    const stack = stacks[this.cardIndex];
    if (!stack) return this.closeCard();
    const fact = factFor(stackName(stack.id)) ?? { name: isItemId(stack.id) ? ITEMS[stack.id].name : stackName(stack.id), fact: '' };
    this.cardPic.replaceChildren(stackPicture(stack.id, this.deps.iconFor, 'fact-pic'));
    this.cardName.textContent = fact.name;
    this.cardText.textContent = fact.fact;
    this.cardBack.disabled = this.cardNext.disabled = stacks.length < 2;
    this.spoken = fact.fact ? factSpeech(fact) : '';
    this.cardSay();
  }

  private cardSay(): void {
    if (this.spoken) this.deps.speech?.say(this.spoken);
  }

  private stopSpeech(): void {
    if (this.spoken) this.deps.speech?.stop(this.spoken);
  }

  private choose(id: StackId, source: string): void {
    const now = this.deps.now ? this.deps.now() : performance.now();
    if (!this.allow(source, now)) return;
    this.deps.select(id);
    this.close();
  }

  private refreshFocus(): void {
    [...this.grid.children].forEach((c, i) => c.classList.toggle('focus', i === this.focus));
    const on = this.focus - this.grid.children.length;
    this.portraits.forEach(({ button }, i) => button.classList.toggle('focus', i === on));
    const stack = (this.portraits[on]?.button ?? this.grid.children[this.focus]) as HTMLElement | undefined;
    stack?.focus({ preventScroll: true });
    stack?.scrollIntoView?.({ block: 'nearest' });
  }

  private render(): void {
    this.grid.replaceChildren();
    const cur = this.deps.current?.();
    this.deps.stacks().forEach(({ id, count }, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bag-stack' + (id === cur ? ' selected' : '');
      b.dataset.stack = String(id);
      b.setAttribute('aria-label', isItemId(id) ? ITEMS[id].name : stackName(id));
      const digit = document.createElement('span');
      digit.className = 'bag-digit';
      digit.textContent = String(count);
      const dots = document.createElement('span');
      dots.className = 'bag-dots';
      for (let d = 0; count <= MAX_DOTS && d < count; d++) dots.appendChild(document.createElement('i'));
      b.append(stackPicture(id, this.deps.iconFor, 'bag-pic'), digit, dots);
      b.addEventListener('focus', () => {
        this.focus = i;
        [...this.grid.children].forEach((c, index) => c.classList.toggle('focus', index === i));
      });
      b.addEventListener('click', e => {
        e.stopPropagation();
        this.focus = i;
        this.choose(id, `bag:${i}`);
      });
      this.grid.appendChild(b);
    });
    this.findButton.hidden = this.deps.stacks().length === 0;
    this.refreshFocus();
  }
}
