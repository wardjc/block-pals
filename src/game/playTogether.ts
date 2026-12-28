import { SKY_GEN, insideWall } from '../core/bounds';
import { canStep, GENTLE_DROP, isStandable, type Cell } from '../core/pathfind';
import type { Land } from '../core/skySave';
import { GEN_VERSION, type GeneratedWorld } from '../core/worldgen';
import type { ConnectHint } from '../net/connectHint';
import { askLocalNetwork, browserName, localNetworkPermission } from '../net/connectTrace';
import { HostSession } from '../net/hostSession';
import { drawQr } from '../net/qr';
import { answerVisit, openVisitDoor } from '../net/rtc';
import { decodeSignal } from '../net/signalling';
import { VisitorBag } from '../net/visitorBag';
import { VisitorSession } from '../net/visitorSession';
import { visitStorage } from '../net/visitStorage';
import { generateAsync } from '../render/genWorker';
import type { GameScene } from '../render/scene';
import type { HeroId } from '../render/variants';
import { VisitCharacter } from '../render/visitCharacter';
import { scanVisitCode, withCamera } from '../ui/visitCamera';
import { connectWords, VISIT_WORDS, VisitPanel, visitFailure } from '../ui/visitPanel';
import type { Pose } from '../net/protocol';
import type { VisitCreatures } from './visitCreatures';
import type { Game } from './game';

type Options = {
  game: Game;
  scene: GameScene;
  land: Land;
  seed: number;
  storage: Storage | null;
  hero: () => HeroId;
  portrait: (id: HeroId) => string;
  save: () => boolean;
  retire: () => boolean;
  creatures: VisitCreatures;
  scenery: () => { stars: number; arch: Cell | null; tree: Cell | null };
};

export const visitBuild = __BUILD_DATE_TIME__.replace(/[^\w.+-]/g, '-');
const testCodes = (import.meta.env.DEV || import.meta.env.MODE === 'e2e')
  && new URLSearchParams(location.search).has('playtogether-test');

function visitorSpawn(game: Game): Cell | null {
  const world = game.world;
  const from = game.player.feetCell();
  const occupied = game.occupied();
  const free = ([x, y, z]: Cell) => insideWall(world, x, z) && isStandable(world, [x, y, z])
    && !occupied.some(([ox, oy, oz]) => x === ox && z === oz && (y === oy || y + 1 === oy));
  for (const radius of [2, 1, 3]) {
    for (const [dx, dz] of [[radius, 0], [-radius, 0], [0, radius], [0, -radius]]) {
      for (const dy of [0, 1, -1]) {
        const feet: Cell = [from[0] + dx, from[1] + dy, from[2] + dz];
        if (free(feet) && (radius !== 1 || canStep(world, from, feet, undefined, GENTLE_DROP))) return feet;
      }
    }
  }
  return null;
}

export class PlayTogether {
  private readonly panel = new VisitPanel();
  private readonly visitorModel: VisitCharacter;
  private attempt?: AbortController;
  private scan?: AbortController;
  private host?: HostSession;
  /** A finished visit whose items could not be stored yet. */
  private debtor?: HostSession;
  private visiting = false;
  private shown = false;
  private readonly drawPose: Pose = { x: 0, y: 0, z: 0, heading: 0, hero: 'A' };
  private lastBadge?: HeroId;

  constructor(private readonly o: Options) { this.visitorModel = new VisitCharacter(o.scene); }

  get busy(): boolean { return !!this.attempt || this.visiting || !!this.host && this.host.state !== 'closed'; }
  get open(): boolean { return this.panel.open; }

  addVisitorCells(cells: Cell[]): void {
    const feet = this.host?.feet;
    const head = this.host?.head;
    if (feet && head) cells.push(feet, head);
  }

  start(role: 'door' | 'visit'): void {
    if (this.busy) {
      if (this.shown) this.confirmEnd(() => this.host?.leave());
      return;
    }
    if (role === 'door' && (!this.o.storage || !this.o.save())) { this.problem(VISIT_WORDS.save); return; }
    const attempt = this.attempt = new AbortController();
    const go = (): void => {
      if (role === 'door') void this.door(attempt.signal);
      else this.scanOffer(attempt.signal);
    };
    if (testCodes) go();
    else void this.permitted(attempt.signal, go);
  }

  /** Without this permission some browsers never call the other device, and do not say so. */
  private async permitted(signal: AbortSignal, go: () => void): Promise<void> {
    const settle = (state: string): void => {
      if (signal.aborted) return;
      if (state === 'denied') this.problem(VISIT_WORDS.network);
      else go();
    };
    const state = await localNetworkPermission();
    if (state !== 'prompt' || signal.aborted) { settle(state); return; }
    this.panel.show('Play together', VISIT_WORDS.ask);
    this.panel.button('Next', () => {
      this.waiting('Play together', VISIT_WORDS.asking);
      void askLocalNetwork(signal).then(settle);
    });
    this.panel.button('Close', () => { this.stopAttempt(); this.panel.close(); });
  }

  private scanOffer(signal: AbortSignal): void {
    this.scanner('Scan code 1', 'Point the camera at code 1 on the other device.', code => void this.visit(code, signal));
  }

  private stopAttempt(): void {
    this.scan?.abort();
    this.attempt?.abort();
    this.attempt = undefined;
  }

  private problem(words: string): void {
    this.stopAttempt();
    this.panel.show('Play together', words);
    this.panel.button('Close', () => this.panel.close());
  }

  /** The two devices never met. The small print is for a photo, to show what went wrong. */
  private unmet(link: { hint(): ConnectHint; details(): string }): void {
    const words = connectWords(link.hint());
    const seen = link.details();
    this.problem(words);
    const note = document.createElement('p');
    note.className = 'visit-details';
    this.panel.add(note);
    void localNetworkPermission().then(state => {
      note.textContent = `Details: ${seen}, ${browserName()}, local network: ${state}`;
      if (state === 'denied') this.panel.say(VISIT_WORDS.network);
    });
  }

  private waiting(title: string, words: string): void {
    this.panel.show(title, words);
    this.panel.button('Close', () => { this.stopAttempt(); this.panel.close(); });
  }

  private scanner(title: string, words: string, read: (code: string) => void, facing: 'environment' | 'user' = 'environment'): void {
    this.scan?.abort();
    const scan = this.scan = new AbortController();
    this.panel.show(title, words);
    const complete = (code: string): void => { scan.abort(); read(code); };
    if (testCodes) {
      const input = document.createElement('textarea');
      input.setAttribute('aria-label', 'Visit test code');
      this.panel.add(input);
      this.panel.button('Read test code', () => complete(input.value));
    } else {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.setAttribute('aria-label', 'Camera');
      this.panel.add(video);
      this.panel.button('Swap camera', () => this.scanner(title, words, read, facing === 'user' ? 'environment' : 'user'));
      scanVisitCode(video, facing, scan.signal, complete, () => this.problem(VISIT_WORDS.camera));
    }
    this.panel.button('Close', () => { this.stopAttempt(); this.panel.close(); });
  }

  private async showCode(title: string, words: string, code: string, signal: AbortSignal, next?: () => void, failed?: () => void): Promise<void> {
    const pixels = await drawQr(code);
    if (signal.aborted) return;
    this.panel.show(title, words);
    const canvas = document.createElement('canvas');
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    canvas.setAttribute('aria-label', title);
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height), 0, 0);
    this.panel.add(canvas);
    if (testCodes) {
      const output = document.createElement('output');
      output.dataset.testid = 'visit-code';
      output.hidden = true;
      output.textContent = code;
      this.panel.add(output);
    }
    if (next) this.panel.button('Scan code 2', next);
    this.panel.button(next ? 'Close' : 'Back to my world', () => { this.stopAttempt(); this.panel.close(); });
    if (failed) this.panel.button('It didn’t connect', failed);
    if (!next) this.panel.button('Scan a new code 1', () => {
      this.stopAttempt();
      this.scanOffer((this.attempt = new AbortController()).signal);
    });
  }

  /** Makes a code while the camera is on, so that it holds an address the other device can find. */
  private addressed<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T | undefined> {
    return testCodes ? task() : withCamera(signal, task);
  }

  private async door(signal: AbortSignal): Promise<void> {
    this.waiting('Open my door', 'Getting code 1 ready. Please allow the camera.');
    try {
      const opened = await this.addressed(signal, async () => {
        const door = openVisitDoor();
        try { return { door, code: await door.code }; }
        catch (error) { door.close(); throw error; }
      });
      if (signal.aborted) { opened?.door.close(); return; }
      if (!opened) { this.problem(VISIT_WORDS.camera); return; }
      const { door, code } = opened;
      const close = () => { clearTimeout(expiry); door.close(); };
      const expiry = window.setTimeout(() => this.problem(VISIT_WORDS.code), door.offer.remaining);
      signal.addEventListener('abort', close, { once: true });
      await this.showCode('Code 1', 'Let the other device scan this code first.', code, signal, () => {
        this.scanner('Scan code 2', 'Point the camera at code 2 on the other device.', answer => {
          void (async () => {
            const decoded = decodeSignal(answer);
            if (decoded?.sessionId !== door.offer.id || decoded.description.type !== 'answer'
              || door.offer.remaining === 0) { this.problem(VISIT_WORDS.code); return; }
            clearTimeout(expiry);
            this.waiting('Open my door', 'Connecting the two games…');
            const transport = await door.acceptAnswer(answer);
            if (signal.aborted) return;
            const { game, land, seed, storage } = this.o;
            const spawn = visitorSpawn(game);
            if (!spawn) { this.problem('There is little room here. Try opening the door in an open space.'); return; }
            const host = new HostSession({
              game, land, seed, spawn, build: visitBuild, offer: door.offer,
              gen: land === 'sky' ? SKY_GEN : GEN_VERSION, bag: new VisitorBag(storage!), saveHost: this.o.save,
              creatures: feet => this.o.creatures.nearby(feet),
              pet: (type, id, feet) => this.o.creatures.pet(type, id, feet),
              scenery: this.o.scenery, hidden: () => document.hidden,
            });
            if (!host.accept(transport)) { host.close(); this.problem(VISIT_WORDS.code); return; }
            this.host = host;
            signal.removeEventListener('abort', close);
            signal.addEventListener('abort', () => host.close(), { once: true });
          })().catch(() => { if (!signal.aborted) this.unmet(door); });
        });
      });
    } catch {
      if (!signal.aborted) this.problem(VISIT_WORDS.connect);
    }
  }

  private async visit(code: string, signal: AbortSignal): Promise<void> {
    if (decodeSignal(code)?.description.type !== 'offer') { this.problem(VISIT_WORDS.code); return; }
    try {
      this.waiting('Visit', 'Getting code 2 ready…');
      const opened = await this.addressed(signal, async () => {
        const answer = answerVisit(code);
        try { return { answer, reply: await answer.code }; }
        catch (error) { answer.close(); throw error; }
      });
      if (signal.aborted) { opened?.answer.close(); return; }
      if (!opened) { this.problem(VISIT_WORDS.camera); return; }
      const { answer, reply } = opened;
      const close = () => answer.close();
      signal.addEventListener('abort', close, { once: true });
      const connected = answer.connected.catch(() => null);
      await this.showCode('Code 2', 'Let the other device scan this code.', reply, signal, undefined, () => this.unmet(answer));
      const transport = await connected;
      if (!transport) { if (!signal.aborted) this.unmet(answer); return; }
      if (signal.aborted) return;
      this.waiting('Visit', 'Opening the other world…');
      let layout: GeneratedWorld | undefined;
      let land: Land = 'home';
      let session: VisitorSession;
      const { startVisitor } = await import('./visitorPlay');
      if (signal.aborted) return;
      const joinWhenReady = (): void => {
        if (this.visiting || signal.aborted) return;
        if (session.state === 'closed') {
          if (session.failure === 'travel') {
            this.stopAttempt();
            this.panel.travelled(() => this.start('visit'));
            this.panel.button('Back to my world', () => this.panel.close());
          } else this.problem(visitFailure(session.failure));
          return;
        }
        if (!session.world || !session.feet || !layout) return;
        const memory = visitStorage(this.o.storage);
        if (!this.o.retire()) { this.problem(VISIT_WORDS.save); return; }
        this.visiting = true;
        this.panel.close();
        try { startVisitor({ session, layout, land, storage: memory, panel: this.panel }); }
        catch {
          session.close();
          this.panel.show('Visit finished', 'Please try again.');
          this.panel.button('Back to my world', () => location.reload());
        }
      };
      session = new VisitorSession({
        transport, sessionId: answer.sessionId, build: visitBuild,
        generate: async header => {
          land = header.land;
          if (header.gen !== (land === 'sky' ? SKY_GEN : GEN_VERSION)) throw new Error('Unknown world version');
          layout = await generateAsync(header.seed, { land });
          return layout.world;
        },
        onUpdate: () => {
          if (!this.visiting && !signal.aborted) queueMicrotask(joinWhenReady);
        },
      });
      signal.removeEventListener('abort', close);
      signal.addEventListener('abort', () => session.close(), { once: true });
    } catch {
      if (!signal.aborted) this.problem(VISIT_WORDS.connect);
    }
  }

  private confirmEnd(end: () => void): void {
    this.panel.show('Play together', 'End this visit?');
    this.panel.button('End visit', end);
    this.panel.button('Keep playing', () => this.panel.close());
  }

  frame(now: number, dt: number): void {
    const host = this.host;
    if (!host) return;
    if (host.state === 'closed') {
      this.host = undefined;
      if (host.owing) this.debtor = host;
      const shown = this.shown;
      this.shown = false;
      this.lastBadge = undefined;
      this.panel.badge();
      this.visitorModel.clear();
      if (testCodes) delete this.o.scene.renderer.domElement.dataset.remoteHero;
      if (shown || !this.attempt || host.failure === 'closed' && !this.panel.open) {
        this.stopAttempt();
        if (shown) this.panel.close();
      } else this.problem(visitFailure(host.failure));
      return;
    }
    const visitor = host.feet;
    if (!visitor) return;
    if (!this.shown) {
      this.panel.close();
      this.shown = true;
    }
    host.frame(now, this.hostPose);
    if (host.hero) {
      if (this.lastBadge !== host.hero) {
        this.lastBadge = host.hero;
        this.panel.badge(this.o.portrait(host.hero), () => this.confirmEnd(() => host.leave()));
        this.setTestHero(host.hero);
      }
      const p = this.drawPose;
      p.x = visitor[0] + 0.5;
      p.y = visitor[1];
      p.z = visitor[2] + 0.5;
      p.heading = host.heading;
      p.hero = host.hero;
      this.visitorModel.draw(p, dt);
    }
  }

  private readonly hostPose = (): Pose => {
    const { pos, visualY, heading } = this.o.game.player;
    return { x: pos.x, y: visualY, z: pos.z, heading, hero: this.o.hero() };
  };

  /** After each save of our player's world (see HostSession.saved). */
  saved(): void {
    this.host?.saved();
    this.debtor?.saved();
    if (!this.debtor?.owing) this.debtor = undefined;
  }

  visibility(): void { this.host?.visibility(); }

  async travel(): Promise<void> {
    await this.host?.travel();
    this.stopAttempt();
  }

  private setTestHero(hero: HeroId): void {
    if (testCodes) this.o.scene.renderer.domElement.dataset.remoteHero = hero;
  }

  leave(): void { this.host?.close(); this.stopAttempt(); }
}
