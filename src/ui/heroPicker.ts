import type { MenuPadState } from '../input/gamepad';
import { HERO_IDS, type HeroId } from '../render/variants';

const LABELS: Record<HeroId, string> = {
  A: 'Yellow shirt', B: 'Purple overalls', C: 'Red shirt',
  D: 'Bear raincoat', E: 'Strawberry cap', F: 'Flying goggles',
};

const COLUMNS = 3;
const ROWS = HERO_IDS.length / COLUMNS;

export class HeroPicker {
  private readonly overlay = document.createElement('div');
  private readonly cards: HTMLButtonElement[];
  private selected = 0;

  constructor(
    private readonly background: HTMLElement[],
    private readonly portrait: (id: HeroId) => string,
    private readonly choose: (id: HeroId) => void,
    private readonly onOpenChange: () => void,
  ) {
    this.overlay.className = 'hero-picker';
    this.overlay.hidden = true;
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.overlay.setAttribute('aria-label', 'Choose a character');

    const grid = document.createElement('div');
    grid.className = 'hero-cards';
    this.cards = HERO_IDS.map(id => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'hero-card';
      button.setAttribute('aria-label', LABELS[id]);
      const image = document.createElement('img');
      image.alt = '';
      image.draggable = false;
      button.append(image);
      button.addEventListener('focus', () => this.highlight(HERO_IDS.indexOf(id), false));
      button.addEventListener('click', () => {
        if (!this.isOpen) return;
        this.choose(id);
        this.overlay.hidden = true;
        for (const element of this.background) element.inert = false;
        this.onOpenChange();
      });
      grid.append(button);
      return button;
    });
    this.overlay.append(grid);
    document.body.append(this.overlay);
    window.addEventListener('keydown', this.onKey, { capture: true });
  }

  get isOpen(): boolean { return !this.overlay.hidden; }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey, true);
    this.overlay.remove();
    for (const element of this.background) element.inert = false;
  }

  open(current: HeroId): void {
    if (this.isOpen) return;
    this.cards.forEach((card, i) => {
      const image = card.querySelector('img')!;
      if (!image.hasAttribute('src')) image.src = this.portrait(HERO_IDS[i]);
    });
    this.overlay.hidden = false;
    for (const element of this.background) element.inert = true;
    this.highlight(HERO_IDS.indexOf(current));
    this.onOpenChange();
  }

  padInput({ x, y, confirm }: MenuPadState): void {
    if (x || y) this.move(x, y);
    if (confirm) this.cards[this.selected].click();
  }

  private highlight(index: number, focus = true): void {
    this.selected = index;
    this.cards.forEach((card, i) => card.classList.toggle('is-selected', i === index));
    if (focus) this.cards[index].focus({ preventScroll: true });
  }

  private move(x: number, y: number): void {
    const column = (this.selected % COLUMNS + x + COLUMNS) % COLUMNS;
    const row = (Math.floor(this.selected / COLUMNS) + y + ROWS) % ROWS;
    this.highlight(row * COLUMNS + column);
  }

  private onKey = (event: KeyboardEvent): void => {
    if (!this.isOpen) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    switch (event.key) {
      case 'ArrowLeft': this.move(-1, 0); break;
      case 'ArrowRight': this.move(1, 0); break;
      case 'ArrowUp': this.move(0, -1); break;
      case 'ArrowDown': this.move(0, 1); break;
      case 'Tab': {
        const step = event.shiftKey ? -1 : 1;
        this.highlight((this.selected + step + this.cards.length) % this.cards.length);
        break;
      }
      case ' ':
      case 'Enter':
        if (!event.repeat) this.cards[this.selected].click();
        break;
    }
  };
}
