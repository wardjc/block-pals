import type { NewsEntry } from '../content/news';

/** How long things must stay quiet (no overlay, nobody talking) before the card appears. */
export const NEWS_CALM_SECONDS = 1.5;

export interface NewsCardDeps {
  /** The game pauses while the card is up (the existing overlay rule). */
  onOpenChange(open: boolean): void;
  say(text: string): void;
  /** Cuts that line only, if it is still being said. */
  hush(text: string): void;
  /** Remembers it; false means it could not be, and then it is not shown. */
  seen(id: string): boolean;
}

/** Pip's "what's new" card: a big picture, a title, one line read aloud, and a big close button. */
export class NewsCard {
  private readonly el = document.createElement('div');
  private readonly picture = document.createElement('div');
  private readonly title = document.createElement('h2');
  private readonly words = document.createElement('p');
  private readonly closeButton = document.createElement('button');
  private waiting: NewsEntry | null = null;
  private shown: NewsEntry | null = null;
  private calmFor = 0;

  constructor(root: HTMLElement, private readonly deps: NewsCardDeps) {
    this.build();
    root.appendChild(this.el);
  }

  get open(): boolean {
    return this.shown !== null;
  }

  offer(entry: NewsEntry | null): void {
    this.waiting = entry;
  }

  /** Called every frame; `calm` means this is a good moment. */
  update(dt: number, calm: boolean): void {
    if (!this.waiting) return;
    this.calmFor = calm ? this.calmFor + Math.max(0, dt) : 0;
    if (this.calmFor >= NEWS_CALM_SECONDS) this.show(this.waiting);
  }

  close(): void {
    const entry = this.shown;
    if (!entry) return;
    this.shown = null;
    this.el.hidden = true;
    this.deps.hush(entry.line);
    this.deps.onOpenChange(false);
  }

  private show(entry: NewsEntry): void {
    this.waiting = null;
    if (!this.deps.seen(entry.id)) return;
    this.shown = entry;
    this.picture.textContent = entry.icon;
    this.title.textContent = entry.title;
    this.words.textContent = entry.line;
    this.el.hidden = false;
    this.deps.onOpenChange(true);
    this.closeButton.focus({ preventScroll: true });
    this.deps.say(entry.line);
  }

  private build(): void {
    this.el.className = 'news-card';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Something new');
    this.picture.className = 'news-picture';
    this.picture.setAttribute('aria-hidden', 'true');
    this.title.className = 'news-title';
    this.words.className = 'news-line';
    this.closeButton.type = 'button';
    this.closeButton.className = 'news-close';
    this.closeButton.setAttribute('aria-label', 'Close');
    this.closeButton.textContent = '✖';
    this.closeButton.addEventListener('click', () => this.close());
    this.el.append(this.picture, this.title, this.words, this.closeButton);
    // Taps and keys are for the card only: they must not also walk him somewhere.
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'])
      this.el.addEventListener(type, e => e.stopPropagation());
    this.el.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Tab') e.preventDefault(); // one button: focus stays on it
      if (e.key === 'Escape') this.close();
    });
  }
}
