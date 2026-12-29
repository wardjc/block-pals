export interface DayEndDeps {
  /** His companion's picture. */
  portrait(): string;
  onOpenChange(open: boolean): void;
  /** Pip's goodbye: when the screen opens, and again whenever his picture is tapped (which may also start the sound). */
  say(tapped: boolean): void;
  /** The grown-ups' three second hold, as on the hidden corner this screen covers. */
  hold(pointerId: number): void;
}

/**
 * "See you tomorrow!": today's play time is used up. Warm and bright, with nothing on it that he can get wrong. It goes
 * by itself when a grown-up adds time or a new day starts.
 */
export class DayEndScreen {
  private readonly el = document.createElement('div');
  private readonly picture = document.createElement('img');
  private open_ = false;

  constructor(root: HTMLElement, private readonly deps: DayEndDeps) {
    this.el.className = 'day-end';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'See you tomorrow');
    this.picture.alt = '';
    const pip = document.createElement('button');
    pip.type = 'button';
    pip.className = 'day-end-pip';
    pip.setAttribute('aria-label', 'Hear Pip again');
    pip.append(this.picture);
    pip.addEventListener('click', () => this.deps.say(true));
    const title = document.createElement('h2');
    title.textContent = 'See you tomorrow!';
    const saved = document.createElement('p');
    saved.textContent = 'Your world is saved.';
    const adults = document.createElement('button');
    adults.type = 'button';
    adults.className = 'day-end-adults';
    adults.textContent = 'Grown-ups: hold for 3 seconds';
    adults.addEventListener('pointerdown', e => this.deps.hold(e.pointerId));
    adults.addEventListener('contextmenu', e => e.preventDefault());
    this.el.append(pip, title, saved, adults);
    // Nothing here may also reach the world behind.
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click', 'keydown'])
      this.el.addEventListener(type, e => e.stopPropagation());
    root.appendChild(this.el);
  }

  get open(): boolean {
    return this.open_;
  }

  show(): void {
    if (this.open_) return;
    this.open_ = true;
    this.picture.src = this.deps.portrait();
    this.el.hidden = false;
    this.deps.onOpenChange(true);
    this.deps.say(false);
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.el.hidden = true;
    this.deps.onOpenChange(false);
  }
}
