import type { MenuPadState } from '../input/gamepad';

const COLUMNS = 3;

export interface PictureChoices<Id extends string> {
  ids: readonly Id[];
  labels: Record<Id, string>;
  /** The dialog's spoken name. */
  name: string;
  /** An extra class for this picker's own layout. */
  className?: string;
}

/** A full screen of big pictures, three across: touch, keyboard and pad. Choosing one closes it. */
export class PicturePicker<Id extends string> {
  private readonly overlay = document.createElement('div');
  private readonly cards: HTMLButtonElement[];
  private readonly ids: readonly Id[];
  private selected = 0;

  constructor(
    choices: PictureChoices<Id>,
    private readonly background: HTMLElement[],
    private readonly portrait: (id: Id) => string,
    private readonly choose: (id: Id) => void,
    private readonly onOpenChange: () => void,
  ) {
    this.ids = choices.ids;
    this.overlay.className = choices.className ? `hero-picker ${choices.className}` : 'hero-picker';
    this.overlay.hidden = true;
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.overlay.setAttribute('aria-label', choices.name);

    const grid = document.createElement('div');
    grid.className = 'hero-cards';
    this.cards = this.ids.map((id, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'hero-card';
      button.setAttribute('aria-label', choices.labels[id]);
      const image = document.createElement('img');
      image.alt = '';
      image.draggable = false;
      button.append(image);
      button.addEventListener('focus', () => this.highlight(index, false));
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

  open(current: Id): void {
    if (this.isOpen) return;
    this.cards.forEach((card, i) => {
      const image = card.querySelector('img')!;
      if (!image.hasAttribute('src')) image.src = this.portrait(this.ids[i]);
    });
    this.overlay.hidden = false;
    for (const element of this.background) element.inert = true;
    this.highlight(this.ids.indexOf(current));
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

  /** Left and right wrap along the row, up and down between rows; a short last row gives its nearest picture. */
  private move(x: number, y: number): void {
    const count = this.cards.length;
    const rows = Math.ceil(count / COLUMNS);
    const inRow = (row: number): number => Math.min(COLUMNS, count - row * COLUMNS);
    let row = Math.floor(this.selected / COLUMNS);
    let column = (this.selected % COLUMNS + x + inRow(row)) % inRow(row);
    row = (row + y + rows) % rows;
    column = Math.min(column, inRow(row) - 1);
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
