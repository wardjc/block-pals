import { ITEMS, isItemId, stackName, type StackId } from '../core/items';
import type { Action } from '../input/mapping';
import { createDebouncer } from '../input/tap';
import { stackPicture, svgPicture } from './picture';
import { controlIcons } from './icons';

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
  private readonly heroButton = document.createElement('button');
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
    if (deps.hero) {
      const me = this.heroButton;
      me.type = 'button';
      me.className = 'bag-hero';
      me.setAttribute('aria-label', 'Change character');
      const picture = document.createElement('img');
      picture.alt = '';
      picture.draggable = false;
      me.append(picture);
      me.addEventListener('click', () => this.changeHero());
      header.prepend(me);
    }
    const shell = document.createElement('div');
    shell.className = 'bag-shell';
    shell.append(header, this.grid);
    this.el.append(shell);
    this.el.addEventListener('keydown', e => {
      if (e.key === 'Escape') this.close();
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
    if (this.deps.hero) this.heroButton.querySelector('img')!.src = this.deps.hero.portrait();
    this.render();
    if (stacks.length === 0) this.closeButton.focus();
    this.deps.onOpenChange(true);
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.el.hidden = true;
    this.deps.onOpenChange(false);
    this.returnFocus?.focus({ preventScroll: true });
  }

  /** Moves the pad highlight by dx (-1 or 1), wrapping round. */
  padMove(dx: number): void {
    // His picture is one more stop after the last stack.
    const n = this.deps.stacks().length + (this.deps.hero ? 1 : 0);
    if (n === 0 || dx === 0) return;
    this.focus = (this.focus + Math.sign(dx) + n) % n;
    this.refreshFocus();
  }

  /** Chooses the highlighted stack. */
  padSelect(): void {
    const stack = this.deps.stacks()[this.focus];
    if (stack) this.choose(stack.id, 'bag:pad');
    else if (this.deps.hero && this.focus === this.deps.stacks().length) this.changeHero();
  }

  private changeHero(): void {
    this.close();
    this.deps.hero?.change();
  }

  /** Pad routing while open: left/right move (edge-triggered), collect chooses, place closes. */
  padInput(stick: [number, number], pressed: Action[]): void {
    const dir = stick[0] > 0.5 ? 1 : stick[0] < -0.5 ? -1 : 0;
    if (dir !== 0 && dir !== this.padX) this.padMove(dir);
    this.padX = dir;
    for (const a of pressed) {
      if (a === 'collect') this.padSelect();
      else if (a === 'place') this.close();
    }
  }

  private choose(id: StackId, source: string): void {
    const now = this.deps.now ? this.deps.now() : performance.now();
    if (!this.allow(source, now)) return;
    this.deps.select(id);
    this.close();
  }

  private refreshFocus(): void {
    [...this.grid.children].forEach((c, i) => c.classList.toggle('focus', i === this.focus));
    const onHero = !!this.deps.hero && this.focus === this.grid.children.length;
    this.heroButton.classList.toggle('focus', onHero);
    const stack = (onHero ? this.heroButton : this.grid.children[this.focus]) as HTMLElement | undefined;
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
    this.refreshFocus();
  }
}
