import type { ConnectHint } from '../net/connectHint';
import type { Failure } from '../net/protocol';

export const VISIT_WORDS = {
  code: 'That code did not fit, or it has run out. Open a new door and try again.',
  camera: 'The camera could not open. A grown-up can check the camera permission and try again.',
  connect: 'The two devices could not connect. Check they are on the same Wi-Fi and try again.',
  ask: 'The browser may ask to find or connect to other devices on your Wi-Fi. Please tap Allow, on both devices.',
  asking: 'If the browser asks about devices on your Wi-Fi, please tap Allow.',
  network: 'This browser is not allowed to reach other devices on the Wi-Fi. Allow “Local network” for this game in the browser’s site settings, then try again.',
  save: 'This game could not be saved. Try again before visiting.',
};

const HINTS: Record<ConnectHint, string> = {
  hidden: 'One device kept its address private, so they could not find each other. Allow the camera on both devices, then try again.',
  apart: 'The two devices seem to be on different networks. Put both on the same Wi-Fi (not mobile data), then try again.',
  blocked: 'Both devices are on the same network, but they could not reach each other. Please try once more. If it keeps happening, the Wi-Fi may be keeping them apart, as guest Wi-Fi often does: try the main Wi-Fi, or a phone’s hotspot.',
};
export const connectWords = (hint: ConnectHint): string => HINTS[hint];

export function visitFailure(reason: Failure | null): string {
  switch (reason) {
    case 'build': return 'The games have different versions. Please update both games and try again.';
    case 'snapshot': return 'The world did not come through quite right. Please try again.';
    case 'protocol': return VISIT_WORDS.code;
    case 'storage': return VISIT_WORDS.save;
    default: return VISIT_WORDS.connect;
  }
}

export class VisitPanel {
  private readonly overlay = document.createElement('div');
  private readonly card = document.createElement('div');
  private readonly picture = document.createElement('button');
  private readonly image = document.createElement('img');

  constructor() {
    this.overlay.className = 'gu-overlay visit-overlay';
    this.overlay.hidden = true;
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.overlay.setAttribute('aria-label', 'Play together');
    this.card.className = 'gu-card visit-card';
    this.overlay.append(this.card);
    this.picture.className = 'visit-picture';
    this.picture.type = 'button';
    this.picture.hidden = true;
    this.picture.setAttribute('aria-label', 'Visit options');
    this.image.alt = '';
    this.picture.append(this.image);
    document.body.append(this.overlay, this.picture);
  }

  get open(): boolean { return !this.overlay.hidden; }

  show(title: string, words: string): void {
    const heading = document.createElement('h2');
    heading.className = 'gu-title';
    heading.textContent = title;
    const message = document.createElement('p');
    message.textContent = words;
    message.setAttribute('role', 'status');
    this.card.replaceChildren(heading, message);
    this.overlay.classList.remove('visit-rest');
    this.overlay.hidden = false;
  }

  /** Changes the words of the open message. */
  say(words: string): void {
    const message = this.card.querySelector('[role="status"]');
    if (message) message.textContent = words;
  }

  rest(title: string, words: string, portrait?: string): void {
    this.show(title, words);
    this.overlay.classList.add('visit-rest');
    if (portrait) {
      const picture = document.createElement('img');
      picture.className = 'visit-rest-picture';
      picture.src = portrait;
      picture.alt = '';
      this.card.prepend(picture);
    }
  }

  travelled(scan: () => void, portrait?: string): void {
    this.rest('Through the arch', 'The other player went through the arch. You can visit again in the next land.', portrait);
    this.button('Scan code 1', scan);
  }

  add(element: HTMLElement): void { this.card.append(element); }

  button(label: string, action: () => void): void {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gu-action';
    button.textContent = label;
    button.onclick = action;
    this.add(button);
  }

  badge(portrait?: string, end?: () => void): void {
    this.picture.hidden = !portrait;
    if (portrait && this.image.getAttribute('src') !== portrait) this.image.src = portrait;
    this.picture.onclick = end ?? null;
  }

  close(): void {
    this.overlay.hidden = true;
    this.card.replaceChildren();
  }
}
