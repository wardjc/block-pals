import { VISIT_FRAME_MS, type Creature, type PetType } from './creatures';
import { VisitRecovery } from './visitRecovery';
import { BlockId } from '../core/blocks';
import { insideWall } from '../core/bounds';
import { Inventory } from '../core/inventory';
import { isPrizeBlock } from '../core/save';
import { canStep, GENTLE_DROP, isStandable, type Cell } from '../core/pathfind';
import type { Land } from '../core/skySave';
import { digBlock, helpBlock, placeBlock, plantBlock } from '../game/blockActions';
import type { Game } from '../game/game';
import { chunkEdits, decode, encode, isFeet, worldChecksum, type Bounds, type Edit, type Failure, type Message, type Pose } from './protocol';
import type { HeroId } from '../render/variants';
import { RateLimit } from './rateLimit';
import type { Transport } from './transport';
import type { VisitOffer } from './visitOffer';
import type { VisitorBag } from './visitorBag';

type Options = {
  game: Game;
  offer: VisitOffer;
  build: string;
  land: Land;
  seed: number;
  gen: number;
  spawn: Cell;
  bag: VisitorBag;
  /** Flush the host's current save, including world and bag, before merging on disconnect. */
  saveHost?: () => boolean;
  creatures?: (feet: Cell) => Creature[];
  pet?: (type: PetType, id: number, feet: Cell) => boolean;
  scenery?: () => { stars: number; arch: Cell | null; tree: Cell | null };
  hidden?: () => boolean;
  now?: () => number;
};

const HANDSHAKE_MS = 20_000;
const SNAPSHOT_MS = 60_000;
const MAX_REPLIES = 128;
/** Nothing a visitor may send is longer. Anything bigger is dropped before it is read. */
const MAX_INPUT = 512;
/** How far aside a visitor may step out of a cell that has filled up (as Player.recover does). */
const FREE_RADIUS = 3;
type Reply = Extract<Message, { type: 'position' }> | Omit<Extract<Message, { type: 'result' }>, 'patches'>;
type Phase = 'open' | 'joining' | 'snapshot' | 'catch-up' | 'ready' | 'ending' | 'closed';

export class HostSession {
  private readonly recovery = new VisitRecovery(() => { this.reason = 'connection'; this.close(); });
  private travelAcknowledged?: () => void;
  private lastFrame = -Infinity;
  private visitorHidden = false;
  private phase: Phase = 'open';
  private transport?: Transport;
  private timer?: ReturnType<typeof setTimeout>;
  private unsubscribe: (() => void)[] = [];
  private readonly pending = new Map<number, Edit>();
  private readonly replies: Reply[] = [];
  private readonly visitorBag = new Inventory();
  private recording = false;
  private recorded = 0;
  /** Items the visitor left that could not be written down yet: tried again after each save. */
  private owes = false;
  private pumping = false;
  private patchIndex = 0;
  private actionId = 0;
  private moveId = 0;
  private visitorFeet: Cell;
  private readonly visitorHead: Cell;
  private visitorHeading = 0;
  private visitorHero: HeroId | null = null;
  private reason: Failure = 'closed';
  private readonly box: Bounds;
  private readonly inputLimit: RateLimit;
  private readonly actionLimit: RateLimit;
  private readonly moveLimit: RateLimit;
  private readonly travelLimit: RateLimit;

  constructor(private readonly options: Options) {
    const { game, spawn, now = () => performance.now() } = options;
    this.visitorFeet = [...spawn];
    this.visitorHead = [spawn[0], spawn[1] + 1, spawn[2]];
    const { sizeX: x, sizeY: y, sizeZ: z } = game.world;
    this.box = { x, y, z };
    this.inputLimit = new RateLimit(60, 80, now);
    this.actionLimit = new RateLimit(5, 3, now);
    this.moveLimit = new RateLimit(14, 5, now);
    this.travelLimit = new RateLimit(4, 1.6, now);
  }

  get state(): Phase { return this.phase; }
  get failure(): Failure { return this.reason; }
  get hero(): HeroId | null { return this.visitorHero; }

  get feet(): Cell | undefined { return this.phase === 'ready' ? this.visitorFeet : undefined; }
  get head(): Cell | undefined { return this.phase === 'ready' ? this.visitorHead : undefined; }
  get heading(): number { return this.visitorHeading; }

  get visitor(): { feet: Cell; heading: number } | null {
    return this.phase === 'ready' ? { feet: [...this.visitorFeet], heading: this.visitorHeading } : null;
  }

  showHost(pose: Pose): void {
    if (this.phase === 'ready') void this.send({ type: 'host-pose', ...pose }).catch(() => this.linkLost());
  }

  frame(now: number, pose: () => Pose): void {
    if (this.phase !== 'ready' || this.recovery.waiting || now - this.lastFrame < VISIT_FRAME_MS) return;
    this.lastFrame = now;
    if (this.transport?.canSendFrame === false || this.options.hidden?.()) return;
    if (this.options.creatures) {
      const rows = this.options.creatures(this.visitorFeet);
      const scenery = this.options.scenery?.() ?? { stars: 0, arch: null, tree: null };
      void this.send({ type: 'creatures', rows, pose: pose(), ...scenery }).catch(() => this.linkLost());
    } else this.showHost(pose());
  }

  visibility(): void {
    if (this.phase !== 'ready' || this.recovery.waiting) return;
    void this.send({ type: 'hidden', hidden: this.options.hidden?.() ?? false }).catch(() => this.linkLost());
  }

  /**
   * Call after each save of the host's world. The visitor's bag is written down only then: if the browser dies, the world
   * and the bag go back to the same moment, so nothing is doubled or lost.
   */
  saved(): void {
    if (this.phase === 'closed') {
      if (this.owes) this.owes = !this.options.bag.merge(this.options.game.inventory);
      return;
    }
    const { revision } = this.visitorBag;
    if (!this.recording || revision === this.recorded) return;
    if (this.options.bag.record(this.visitorBag)) this.recorded = revision;
    else void this.end('storage');
  }

  /** Still holding items that are written nowhere. */
  get owing(): boolean { return this.owes; }

  leave(): void { void this.end('closed'); }
  travel(): Promise<void> { return this.end('travel'); }

  private linkLost(): void {
    if (this.phase === 'ready' && this.transport?.onLink) this.recovery.change(false);
    else this.close();
  }

  accept(transport: Transport): boolean {
    if (this.phase !== 'open' || !this.options.offer.claim()) return false;
    this.transport = transport;
    this.phase = 'joining';
    this.deadline(HANDSHAKE_MS);
    this.subscribe(transport.onClose(() => this.linkLost()));
    if (transport.onLink) this.subscribe(transport.onLink(online => {
      if (this.phase !== 'ready') return;
      this.recovery.change(online);
      if (online) { this.visibility(); this.pump(); }
    }));
    this.subscribe(transport.onMessage(wire => this.receive(wire)));
    return this.state !== 'closed';
  }

  private subscribe(unsubscribe: () => void): void {
    if (this.phase === 'closed') unsubscribe();
    else this.unsubscribe.push(unsubscribe);
  }

  close(): void {
    if (this.phase === 'closed') return;
    this.phase = 'closed';
    this.options.offer.close();
    this.recovery.clear();
    this.travelAcknowledged?.();
    clearTimeout(this.timer);
    for (const stop of this.unsubscribe.splice(0)) stop();
    this.pending.clear();
    this.replies.length = 0;
    this.transport?.close();
    if (this.recording) {
      const { bag, saveHost, game } = this.options;
      let merged = false;
      try {
        if (!bag.record(this.visitorBag)) bag.finish(); // the ledger keeps the newest bag in memory for later
        merged = (saveHost?.() ?? true) && bag.merge(game.inventory);
      } catch { /* The ledger still holds anything owed. */ }
      this.recording = false;
      this.owes = !merged;
    }
  }

  private deadline(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.end('timeout'), ms);
  }

  private async end(reason: Failure): Promise<void> {
    if (this.phase === 'ending' || this.phase === 'closed') return;
    this.phase = 'ending';
    this.reason = reason;
    clearTimeout(this.timer);
    // Never wait indefinitely on a blocked channel just to deliver a reason.
    if (this.recovery.waiting) { this.close(); return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const delivered = reason === 'travel' ? new Promise<void>(resolve => { this.travelAcknowledged = resolve; }) : undefined;
      await Promise.race([
        this.send({ type: 'end', reason }).then(() => delivered),
        new Promise<void>(resolve => { timer = setTimeout(resolve, 1000); }),
      ]);
    } catch { /* The other page can also finish after a lost connection. */ }
    finally { clearTimeout(timer); this.close(); }
  }

  private async send(message: Message): Promise<void> {
    if (!this.transport || this.phase === 'closed') throw new Error('Visit closed');
    await this.transport.send(encode(message, this.box));
  }

  private receive(wire: string): void {
    if (wire.length > MAX_INPUT || !this.inputLimit.take()) return;
    if (this.phase === 'ending' && this.travelAcknowledged) {
      if (wire.length <= 32 && decode(wire)?.type === 'travel-ok') this.travelAcknowledged();
      return;
    }
    if (this.phase === 'ending' || this.phase === 'closed') return;
    const message = decode(wire, this.box);
    if (!message) return;
    if (message.type === 'end') { this.leave(); return; }
    if (this.phase === 'joining' && message.type === 'hello') {
      if (message.session !== this.options.offer.id || this.options.offer.remaining === 0) { this.end('protocol'); return; }
      if (message.build !== this.options.build) { this.end('build'); return; }
      if (!this.allowed(this.visitorFeet)) { this.end('snapshot'); return; }
      if (!this.options.bag.begin()) { this.end('storage'); return; }
      this.recording = true;
      this.phase = 'snapshot';
      this.deadline(SNAPSHOT_MS);
      void this.snapshot().catch(() => this.end('snapshot'));
      return;
    }
    if (this.phase === 'snapshot' && message.type === 'snapshot-ok' && this.snapshotSent) {
      this.phase = 'catch-up';
      this.pump();
      return;
    }
    if (this.phase !== 'ready') return;
    if (message.type === 'hidden') this.visitorHidden = message.hidden;
    if (message.type === 'intent' || message.type === 'pet') this.act(message);
    if (message.type === 'move') this.move(message);
    if (message.type === 'hero') this.visitorHero ??= message.hero;
  }

  private snapshotSent = false;

  private async snapshot(): Promise<void> {
    const { game, build, land, seed, gen } = this.options;
    const world = game.world;
    // Capture all three together in one turn. The listener then collects every subsequent
    // change, including a later write to a cell already present in the snapshot.
    this.subscribe(world.onChange((x, y, z) => {
      this.pending.set(x + world.sizeX * (z + y * world.sizeZ), [x, y, z, world.get(x, y, z)]);
      if (this.phase === 'ready') this.pump();
    }));
    const edits = world.edits();
    const checksum = worldChecksum(world.buffer);
    await this.send({ type: 'snapshot', build, land, seed, gen, count: edits.length, feet: this.visitorFeet });
    let index = 0;
    for (const part of chunkEdits(edits)) {
      if (this.phase !== 'snapshot') return;
      await this.send({ type: 'snapshot-edits', index: index++, edits: part });
    }
    if (this.phase !== 'snapshot') return;
    this.snapshotSent = true;
    await this.send({ type: 'snapshot-end', checksum });
  }

  private pump(): void {
    if (this.pumping || this.recovery.waiting) return;
    this.pumping = true;
    queueMicrotask(() => {
      void this.flush().catch(() => this.linkLost()).finally(() => {
        this.pumping = false;
        if ((this.phase === 'ready' || this.phase === 'catch-up') && (this.pending.size || this.replies.length)) this.pump();
      });
    });
  }

  private async flush(): Promise<void> {
    while (!this.recovery.waiting && (this.phase === 'catch-up' || this.phase === 'ready')) {
      if (this.pending.size > 0) {
        const batch = Array.from(this.pending.values());
        this.pending.clear();
        for (const edits of chunkEdits(batch)) {
          if (this.state !== 'catch-up' && this.state !== 'ready') return;
          await this.send({ type: 'patch', index: this.patchIndex++, edits });
        }
        continue;
      }
      const reply = this.replies.shift();
      if (reply) await this.send(reply.type === 'result' ? { ...reply, patches: this.patchIndex } : reply);
      else if (this.pending.size === 0) {
        if (this.state === 'catch-up') {
          this.phase = 'ready';
          clearTimeout(this.timer);
          await this.send({ type: 'ready', patches: this.patchIndex });
          this.visibility();
          continue;
        }
        return;
      }
    }
  }

  private reply(message: Reply): void {
    if (this.replies.length >= MAX_REPLIES) { this.end('protocol'); return; }
    this.replies.push(message);
    this.pump();
  }

  private allowed(feet: Cell): boolean {
    const world = this.options.game.world;
    return isFeet(feet, this.box) && insideWall(world, feet[0], feet[2]) && isStandable(world, feet);
  }

  private move({ id, feet, heading }: Extract<Message, { type: 'move' }>): void {
    if (id <= this.moveId) return;
    this.moveId = id;
    const from = this.visitorFeet;
    const distance = Math.hypot(feet[0] - from[0], feet[2] - from[2]);
    const same = distance === 0 && feet[1] === from[1];
    if (!this.visitorHidden && this.moveLimit.take() && this.allowed(feet) && (same || this.freeing(from, feet)
      || (distance > 0 && distance <= Math.SQRT2 && canStep(this.options.game.world, from, feet, undefined, GENTLE_DROP)
        && this.travelLimit.take(distance)))) {
      this.visitorFeet = feet;
      this.visitorHead[0] = feet[0];
      this.visitorHead[1] = feet[1] + 1;
      this.visitorHead[2] = feet[2];
      this.visitorHeading = heading;
    }
    this.reply({ type: 'position', id, feet: this.visitorFeet });
  }

  /** A tree grew, or our player built, where the visitor stood: let them step out, or nothing would ever work again. */
  private freeing(from: Cell, to: Cell): boolean {
    return Math.max(Math.abs(to[0] - from[0]), Math.abs(to[2] - from[2])) <= FREE_RADIUS && !this.allowed(from);
  }

  private act(message: Extract<Message, { type: 'intent' | 'pet' }>): void {
    if (message.id <= this.actionId) return;
    this.actionId = message.id;
    const bag = this.visitorBag;
    const accepted = !this.visitorHidden && this.actionLimit.take() && (message.type === 'intent'
      ? this.apply(message) : this.allowed(this.visitorFeet)
        && (this.options.pet?.(message.creature, message.target, this.visitorFeet) ?? false));
    this.reply({ type: 'result', id: message.id, accepted, bag: bag.slots().map(id => [id, bag.count(id)]) });
  }

  private apply({ action, cell, held }: Extract<Message, { type: 'intent' }>): boolean {
    const { game } = this.options;
    const { world, farm } = game;
    const feet = this.visitorFeet;
    if (!this.allowed(feet)) return false;
    const occupied = (): Cell[] => {
      const [gx, gy, gz] = game.player.feetCell();
      return [...game.occupied(), [gx, gy, gz], [gx, gy + 1, gz], feet, [feet[0], feet[1] + 1, feet[2]]];
    };
    const block = world.get(...cell);
    if (isPrizeBlock(block) || block === BlockId.StarBlock || block === BlockId.Chest || block === BlockId.ChestOpen
      || (held !== undefined && (isPrizeBlock(held) || held === BlockId.StarBlock))) return false;
    game.visitorActing = true;
    try {
      switch (action) {
        case 'dig': return digBlock(world, farm, this.visitorBag, feet, occupied, cell);
        case 'place': return held !== undefined && placeBlock(world, this.visitorBag, feet, occupied, cell, held);
        case 'plant': return held !== undefined && plantBlock(farm, this.visitorBag, feet, occupied, cell, held);
        case 'help': return helpBlock(farm, feet, cell);
        case 'open': return false;
      }
    } finally {
      game.visitorActing = false;
    }
  }
}
