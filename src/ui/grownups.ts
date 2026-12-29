import type { UpdateState } from '../pwa';
import { checkSum, HoldGate, makeSum } from '../core/gate';
import { ALL_SAVE_KEYS } from '../core/save';
import { transferResetKeys } from '../core/saveTransfer';
import { DAILY_OPTIONS, REMINDER_OPTIONS, type UsageTracker } from '../core/usage';
import { saveMapping, type ButtonMapping } from '../input/mapping';
import { createTransferSection } from './transferSection';
import { VIEW_SETTINGS, type ViewSetting } from '../render/viewDistance';
import { saveViewSetting } from '../render/viewSetting';
import { MUSIC_SETTINGS, saveMusicSetting, type MusicSetting } from '../audio/musicSetting';
import { SPEED_PLACES, type SpeedPlace, type SpeedReport } from '../game/speedLog';

const VIEW_LABELS: Record<ViewSetting, string> = { auto: 'Auto', near: 'Near', medium: 'Medium', far: 'Far' };

const MUSIC_LABELS: Record<MusicSetting, string> = { off: 'Off', quiet: 'Quiet', normal: 'Normal' };

const PLACE_LABELS: Record<SpeedPlace, string> = { home: 'Home', islands: 'Sky islands', town: 'Dinosaur town' };

const UPDATE_TEXT: Record<UpdateState, string> = {
  unknown: 'Updates have not been checked yet.',
  checking: 'Checking for updates…',
  current: 'This is the newest version.',
  downloading: 'Downloading an update. Keep the game open for a minute.',
  ready: 'An update is ready.',
  failed: 'An update could not be stored. The tablet may be low on space: free some up in its settings, then try again. Do not clear this app\'s data, as that deletes the saved world.',
  offline: 'Playing offline, so updates can’t be checked. Connect to Wi-Fi to get the newest version.',
};

export interface GrownUpsDeps {
  usage: UsageTracker;
  storage: Storage | null;
  /** Used for "Set up controller". */
  captureButton(): Promise<number>;
  cancelCapture(): void;
  getMapping(): ButtonMapping;
  onMappingSaved(m: ButtonMapping): void;
  /** The app updating itself: how it is going, look again, and save then switch (false: the save failed, so nothing happens). */
  updates?: { state(): UpdateState; check(): void; apply(): boolean | string };
  /** Stops autosave so it cannot rewrite the save while resetting. */
  stopAutosave(): void;
  /** Starts autosave again when a load-a-copy is abandoned after autosave was stopped. */
  resumeAutosave?(): void;
  /** Writes the running game now (true when it was written): "save a copy" then copies the stored save. */
  flushSave?(): boolean;
  /** The running game as a v3 save, copied when it could not be written first (never stale progress). */
  snapshotSave?(): string;
  /** The live sky, to go with snapshotSave; null at home. */
  skySnapshot?(): string | null;
  onOpenChange(open: boolean): void;
  /** The grown-ups' "View distance" choice (stored by the panel under blockpals.view.v1). */
  getViewSetting?(): ViewSetting;
  onViewSettingSaved?(s: ViewSetting): void;
  /** The grown-ups' "Music" choice (stored by the panel under blockpals.music.v1). */
  getMusicSetting?(): MusicSetting;
  onMusicSettingSaved?(s: MusicSetting): void;
  changeCharacter?: { portrait(): string; open(): void };
  playTogether?(role: 'door' | 'visit'): void;
  /** How smoothly the last half minute of play ran in each place, and the size of the picture drawn. */
  speed?: { report(place: SpeedPlace): SpeedReport | null; picture(): string };
  reload?: () => void;
  /** Test seam for the checksum. */
  sha256?: (text: string) => Promise<string>;
  now?: () => number;
}

/** The sum gate closes by itself after this long without a tap, so a child is never stuck on it. */
const GATE_IDLE_MS = 20_000;

const STEPS: Array<{ key: 'collect' | 'place' | 'nextSlot'; label: string }> = [
  { key: 'collect', label: 'Collect' },
  { key: 'place', label: 'Place' },
  { key: 'nextSlot', label: 'Next slot' },
];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  if (tag === 'button') (e as HTMLButtonElement).type = 'button';
  return e;
}

/** One titled card on the page. */
function section(kind: string, title: string, note = ''): HTMLElement {
  const box = el('section', `gu-section gu-section-${kind}`);
  box.append(el('h3', 'gu-heading', title));
  if (note) box.append(el('p', 'gu-note', note));
  return box;
}

function localKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export class GrownUps {
  private readonly hold = new HoldGate(3000);
  private readonly ring = el('div', 'gu-ring');
  private readonly overlay = el('div', 'gu-overlay');
  private raf = 0;
  private holdPointer: number | null = null;
  private open_ = false;
  private captureRun = 0;
  private gateTimer = 0;
  /** Bumped whenever the panel closes, the gate comes up or the panel is rebuilt: anything started earlier is stale. */
  private session = 0;

  constructor(root: HTMLElement, private readonly deps: GrownUpsDeps) {
    this.ring.hidden = true;
    this.overlay.hidden = true;
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'])
      this.overlay.addEventListener(type, e => e.stopPropagation());
    root.append(this.ring, this.overlay);
  }

  get isOpen(): boolean {
    return this.open_;
  }

  private now(): number {
    return (this.deps.now ?? (() => performance.now()))();
  }

  holdStart(pointerId = 0): void {
    if (this.open_ || this.hold.active) return;
    this.holdPointer = pointerId;
    this.hold.start(this.now());
    this.ring.hidden = false;
    const step = (): void => {
      const t = this.now();
      this.ring.style.setProperty('--p', String(this.hold.progress(t) * 360) + 'deg');
      if (this.hold.poll(t)) {
        this.ring.hidden = true;
        this.showGate();
        return;
      }
      if (this.hold.active) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  holdEnd(pointerId = 0): void {
    if (this.holdPointer !== null && pointerId !== this.holdPointer) return;
    this.holdPointer = null;
    this.hold.release();
    cancelAnimationFrame(this.raf);
    this.ring.hidden = true;
  }

  private show(): void {
    if (!this.open_) {
      this.open_ = true;
      this.deps.onOpenChange(true);
    }
    this.overlay.hidden = false;
    this.overlay.replaceChildren();
  }

  close(): void {
    this.session++;
    this.stopGateTimer();
    this.captureRun++;
    this.deps.cancelCapture();
    this.overlay.hidden = true;
    this.overlay.replaceChildren();
    if (this.open_) {
      this.open_ = false;
      this.deps.onOpenChange(false);
    }
  }

  private stopGateTimer(): void {
    clearTimeout(this.gateTimer);
    this.gateTimer = 0;
  }

  private restartGateTimer = (): void => {
    clearTimeout(this.gateTimer);
    this.gateTimer = window.setTimeout(() => this.close(), GATE_IDLE_MS);
  };

  private showGate(): void {
    this.session++;
    this.show();
    this.restartGateTimer();
    const sum = makeSum();
    let input = '';
    const card = el('div', 'gu-card gu-gate');
    const question = el('div', 'gu-sum', `${sum.a} + ${sum.b} = ?`);
    question.dataset.testid = 'gate-sum';
    const display = el('div', 'gu-display', ' ');
    const pad = el('div', 'gu-pad');
    const refresh = (): void => { display.textContent = input || ' '; };
    const key = (label: string, cls: string, fn: () => void): void => {
      const b = el('button', 'gu-key ' + cls, label);
      b.addEventListener('click', fn);
      pad.appendChild(b);
    };
    for (const d of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) key(d, '', () => { if (input.length < 3) { input += d; refresh(); } });
    key('⌫', 'gu-del', () => { input = input.slice(0, -1); refresh(); });
    key('0', '', () => { if (input.length < 3) { input += '0'; refresh(); } });
    key('OK', 'gu-ok', () => {
      if (checkSum(sum, input)) this.showPanel();
      else this.close(); // wrong answer closes quietly
    });
    card.append(question, display, pad);
    // Only while this gate is still up: the OK click bubbles here after it opened the panel.
    const poke = (): void => { if (this.gateTimer !== 0 && card.isConnected) this.restartGateTimer(); };
    card.addEventListener('pointerdown', poke);
    card.addEventListener('click', poke);
    // A big way out for a child who got here by accident.
    const x = el('button', 'gu-x', '✖');
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', () => this.close());
    this.overlay.append(card, x);
  }

  /** One line saying whether the game is up to date, and a button when there is something to do about it. */
  private updateRow(updates: NonNullable<GrownUpsDeps['updates']>): HTMLElement {
    const row = el('div', 'gu-update');
    const text = el('span', 'gu-update-text');
    const button = el('button', 'gu-opt');
    let problem = '';
    const refresh = (): void => {
      const state = updates.state();
      text.textContent = problem || UPDATE_TEXT[state];
      button.textContent = state === 'ready' ? 'Update now' : 'Check for updates';
      button.hidden = state === 'checking' || state === 'downloading';
    };
    button.addEventListener('click', () => {
      problem = '';
      if (updates.state() !== 'ready') updates.check();
      else {
        const applied = updates.apply();
        if (typeof applied === 'string') problem = applied;
        else if (!applied) problem = 'The game could not be saved first, so it has not updated.';
      }
      refresh();
    });
    row.append(text, button);
    updates.check();
    refresh();
    const timer = window.setInterval(() => { if (row.isConnected) refresh(); else window.clearInterval(timer); }, 500);
    return row;
  }

  /** The daily play time, what is left of it, and a way to give more. */
  private dailySection(time: HTMLElement, usage: UsageTracker): void {
    const options = el('div', 'gu-options gu-daily');
    const left = el('p', 'gu-note gu-left');
    left.setAttribute('role', 'status');
    const more = el('button', 'gu-action gu-more', '10 more minutes today');
    const refresh = (): void => {
      options.querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.daily) === usage.dailyMinutes));
      const ms = usage.leftMs();
      const n = Math.ceil((ms ?? 0) / 60_000);
      left.hidden = more.hidden = ms === null;
      left.textContent = n === 0
        ? 'Today’s time is used up. The game will finish when you close this menu.'
        : `${n} minute${n === 1 ? '' : 's'} left today.`;
    };
    for (const m of DAILY_OPTIONS) {
      const b = el('button', 'gu-opt', m === 0 ? 'Off' : `${m} min`);
      b.dataset.daily = String(m);
      b.addEventListener('click', () => { usage.dailyMinutes = m; usage.flush(); refresh(); });
      options.append(b);
    }
    more.addEventListener('click', () => { usage.addToday(10); usage.flush(); refresh(); });
    time.append(
      el('h4', 'gu-sub', 'Daily play time'),
      el('p', 'gu-note', 'Pip says when five minutes are left. Then the game saves and stops until tomorrow. It waits for a puzzle to be finished. Counts play on this device only.'),
      options, left, more,
    );
    refresh();
  }

  /** How smoothly the game has been running, to read out or photograph. */
  private speedSection(speed: NonNullable<GrownUpsDeps['speed']>): HTMLElement {
    // Folded away: it is only wanted when the game feels slow.
    const box = el('details', 'gu-speed');
    box.append(
      el('summary', '', 'Speed'),
      el('p', 'gu-note', 'The last half minute of play in each place. 30 or more pictures a second looks smooth.'),
    );
    for (const place of SPEED_PLACES) {
      const r = speed.report(place);
      const row = el('div', 'gu-speed-row');
      row.dataset.place = place;
      row.append(el('strong', '', PLACE_LABELS[place]));
      if (r) {
        const n = (v: number): string => Math.round(v).toLocaleString('en-GB');
        row.append(
          el('span', 'gu-speed-main', `${n(r.fps)} pictures a second, ${r.jerks} ${r.jerks === 1 ? 'jerk' : 'jerks'} in ${r.seconds} s`),
          el('small', '', `Longest ${n(r.worstMs)} ms · game ${r.workMs.toFixed(1)} ms · ${n(r.triangles)} triangles · ${n(r.draws)} draws · view ${n(r.view)}`),
        );
      } else row.append(el('span', 'gu-speed-main', 'Not played yet'));
      box.append(row);
    }
    box.append(el('small', '', `Picture size ${speed.picture()}`));
    return box;
  }

  private showPanel(note = ''): void {
    const token = ++this.session;
    this.stopGateTimer();
    this.show();
    const { usage } = this.deps;
    const card = el('div', 'gu-card gu-panel');
    card.appendChild(el('h2', 'gu-title', 'Grown-ups'));
    const sections = el('div', 'gu-sections');
    card.appendChild(sections);

    const time = section('time', 'Play time');
    sections.append(time);
    const today = Math.round(usage.minutesOn(localKey(new Date())));
    const todayEl = el('p', 'gu-today', `Today: ${today} minute${today === 1 ? '' : 's'} played`);
    time.appendChild(todayEl);

    const days = usage.last7Days().map(d => ({ ...d, minutes: Math.round(d.minutes) }));
    const max = Math.max(1, ...days.map(d => d.minutes));
    const bars = el('div', 'gu-bars');
    for (const d of days) {
      const row = el('div', 'gu-bar-row');
      const bar = el('div', 'gu-bar');
      bar.style.width = `${Math.round((d.minutes / max) * 100)}%`;
      row.append(el('span', 'gu-bar-date', new Date(`${d.date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })), bar, el('span', 'gu-bar-min', `${d.minutes} min`));
      bars.appendChild(row);
    }
    time.appendChild(bars);

    this.dailySection(time, usage);
    time.append(el('h4', 'gu-sub', 'Break reminder'), el('p', 'gu-note', 'A gentle suggestion only. It never stops the game.'));
    const sel = el('div', 'gu-options');
    const mark = (): void => {
      sel.querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.minutes) === usage.reminderMinutes));
    };
    for (const m of REMINDER_OPTIONS) {
      const b = el('button', 'gu-opt', m === 0 ? 'Off' : `${m} min`);
      b.dataset.minutes = String(m);
      b.addEventListener('click', () => { usage.reminderMinutes = m; usage.flush(); mark(); });
      sel.appendChild(b);
    }
    time.appendChild(sel);
    mark();

    if (this.deps.playTogether) {
      const together = section('together', 'Play together', 'Two devices on the same Wi-Fi. One opens the door, the other visits.');
      const door = el('button', 'gu-action', 'Open my door');
      const visit = el('button', 'gu-action', 'Visit');
      door.onclick = () => this.deps.playTogether?.('door');
      visit.onclick = () => this.deps.playTogether?.('visit');
      const pair = el('div', 'gu-pair');
      pair.append(door, visit);
      together.append(pair);
      sections.append(together);
    }

    const senses = section('senses', 'Sound and picture');
    sections.append(senses);
    senses.append(el('h4', 'gu-sub', 'Music'), el('p', 'gu-note', 'Gentle background music, quieter still while anyone is talking.'));
    const tunes = el('div', 'gu-options gu-music');
    const markMusic = (): void => {
      const current = this.deps.getMusicSetting?.() ?? 'quiet';
      tunes.querySelectorAll('button').forEach(b => {
        const on = b.dataset.music === current;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
    };
    for (const m of MUSIC_SETTINGS) {
      const label = MUSIC_LABELS[m];
      const b = el('button', 'gu-opt', label);
      b.dataset.music = m;
      b.setAttribute('aria-label', `Music: ${label}`);
      b.addEventListener('click', () => {
        saveMusicSetting(this.deps.storage, m);
        this.deps.onMusicSettingSaved?.(m);
        markMusic();
      });
      tunes.appendChild(b);
    }
    senses.appendChild(tunes);
    markMusic();

    senses.append(el('h4', 'gu-sub', 'View distance'), el('p', 'gu-note', 'How far he can see. Auto adjusts to the tablet.'));
    const views = el('div', 'gu-options gu-view');
    const markView = (): void => {
      const current = this.deps.getViewSetting?.() ?? 'auto';
      views.querySelectorAll('button').forEach(b => {
        const on = b.dataset.view === current;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
    };
    for (const v of VIEW_SETTINGS) {
      const label = VIEW_LABELS[v];
      const b = el('button', 'gu-opt', label);
      b.dataset.view = v;
      b.setAttribute('aria-label', `View distance: ${label}`);
      b.addEventListener('click', () => {
        // Applies at once (no Close needed): a tablet setting, not part of the saved game.
        saveViewSetting(this.deps.storage, v);
        this.deps.onViewSettingSaved?.(v);
        markView();
      });
      views.appendChild(b);
    }
    senses.appendChild(views);
    markView();

    if (this.deps.speed) senses.appendChild(this.speedSection(this.deps.speed));

    const player = section('player', 'Player and controller');
    sections.append(player);
    const character = this.deps.changeCharacter;
    if (character) {
      const change = el('button', 'gu-action gu-character', 'Change character');
      const picture = el('img', '');
      picture.alt = '';
      picture.src = character.portrait();
      change.prepend(picture);
      change.addEventListener('click', () => {
        character.open();
        this.close();
      });
      player.appendChild(change);
    }

    const setup = el('button', 'gu-action', 'Set up controller');
    const status = el('p', 'gu-status');
    setup.addEventListener('click', () => this.setupController(status));
    player.append(setup, status);

    const saved = section('saved', 'His saved game');
    sections.append(saved);
    saved.appendChild(createTransferSection({
      storage: this.deps.storage,
      now: () => Date.now(),
      host: {
        present: c => { this.overlay.replaceChildren(c); },
        back: msg => this.showPanel(msg),
      },
      stopAutosave: this.deps.stopAutosave,
      resumeAutosave: this.deps.resumeAutosave,
      flush: this.deps.flushSave ? () => this.deps.flushSave!() : undefined,
      snapshot: this.deps.snapshotSave ? () => this.deps.snapshotSave!() : undefined,
      skySnapshot: this.deps.skySnapshot,
      reload: this.deps.reload ?? (() => location.reload()),
      app: 'block-pals',
      sha256: this.deps.sha256,
      isCurrent: () => token === this.session,
    }, note));

    const version = section('version', 'Updates');
    if (this.deps.updates) version.append(this.updateRow(this.deps.updates));
    version.append(el('p', 'gu-version', `Version: ${__BUILD_DATE_TIME__}`));
    sections.append(version);

    // By itself at the very end, away from everything tapped day to day.
    const danger = section('danger', 'Start again', 'Deletes his game from this device. Save a copy first.');
    const reset = el('button', 'gu-action gu-danger', 'Reset progress');
    const confirm = el('div', 'gu-confirm');
    confirm.hidden = true;
    reset.addEventListener('click', () => { confirm.hidden = false; reset.hidden = true; });
    confirm.append(
      el('p', 'gu-warn', "This deletes this device's game and all safety copies kept in this browser. Files you saved elsewhere and usage history are kept. Are you sure?"),
    );
    const yes = el('button', 'gu-action gu-danger', 'Yes, reset everything');
    yes.addEventListener('click', () => this.resetProgress());
    const no = el('button', 'gu-action', 'No, keep it');
    no.addEventListener('click', () => { confirm.hidden = true; reset.hidden = false; });
    confirm.append(yes, no);
    danger.append(reset, confirm);
    card.append(danger);

    const done = el('button', 'gu-close', 'Close');
    done.addEventListener('click', () => this.close());
    card.appendChild(done);
    this.overlay.appendChild(card);
  }

  private async setupController(status: HTMLElement): Promise<void> {
    const run = ++this.captureRun;
    const next = { ...this.deps.getMapping() };
    for (const step of STEPS) {
      status.textContent = `Press the button for "${step.label}" on the controller...`;
      const button = await this.deps.captureButton();
      if (run !== this.captureRun) return;
      next[step.key] = button;
    }
    saveMapping(this.deps.storage, next);
    this.deps.onMappingSaved(next);
    status.textContent = 'Controller saved.';
  }

  private resetProgress(): void {
    this.session++; // any file read still in flight is now stale
    this.deps.stopAutosave();
    // The grown-ups' reset is the only thing that ever deletes the old v1 save and its backup.
    for (const key of [...ALL_SAVE_KEYS, ...transferResetKeys()]) {
      try { this.deps.storage?.removeItem(key); } catch { /* storage blocked: nothing to clear */ }
    }
    this.deps.usage.flush();
    (this.deps.reload ?? (() => location.reload()))();
  }
}
