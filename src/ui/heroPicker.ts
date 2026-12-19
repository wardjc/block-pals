import { HERO_IDS, type HeroId } from '../render/variants';

const LABELS: Record<HeroId, string> = {
  A: 'Yellow shirt', B: 'Purple overalls', C: 'Red shirt',
};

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

    const row = document.createElement('div');
    row.className = 'hero-cards';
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
      row.append(button);
      return button;
    });
    this.overlay.append(row);
    document.body.append(this.overlay);
    window.addEventListener('keydown', this.onKey, { capture: true });
  }

  get isOpen(): boolean { return !this.overlay.hidden; }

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

  padInput(direction: number, confirm: boolean): void {
    if (direction) this.move(direction);
    if (confirm) this.cards[this.selected].click();
  }

  private highlight(index: number, focus = true): void {
    this.selected = index;
    this.cards.forEach((card, i) => card.classList.toggle('is-selected', i === index));
    if (focus) this.cards[index].focus();
  }

  private move(direction: number): void {
    this.highlight((this.selected + direction + this.cards.length) % this.cards.length);
  }

  private onKey = (event: KeyboardEvent): void => {
    if (!this.isOpen) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowUp': this.move(-1); break;
      case 'ArrowRight':
      case 'ArrowDown': this.move(1); break;
      case 'Tab': this.move(event.shiftKey ? -1 : 1); break;
      case ' ':
      case 'Enter':
        if (!event.repeat) this.cards[this.selected].click();
        break;
    }
  };
}
