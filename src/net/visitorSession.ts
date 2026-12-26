import type { Creature, PetType } from './creatures';
import { VisitRecovery } from './visitRecovery';
import { BlockId } from '../core/blocks';
import { cropBlock, cropOf } from '../core/crops';
import { Inventory } from '../core/inventory';
import { ItemId, type StackId } from '../core/items';
import type { Cell } from '../core/pathfind';
import type { World } from '../core/world';
import { decode, encode, isCell, isFeet, landBounds, type Action, type Bounds, type Failure, type Message, type Pose } from './protocol';
import type { HeroId } from '../render/variants';
import { generateVisit, Snapshot, type SnapshotHeader } from './snapshot';
import type { Transport } from './transport';

type Options = {
  transport: Transport;
  sessionId: string;
  build: string;
  generate?: (header: SnapshotHeader) => World | Promise<World>;
  onUpdate?: () => void;
};

type Phase = 'joining' | 'loading' | 'ready' | 'closed';
type Result = { id: number; accepted: boolean };
type Prediction = { cell: Cell; block: BlockId };

const plants: Partial<Record<StackId, BlockId>> = {
  [ItemId.WheatSeed]: BlockId.Wheat0, [ItemId.CarrotSeed]: BlockId.Carrot0,
  [ItemId.PotatoSeed]: BlockId.Potato0, [ItemId.AppleSapling]: BlockId.Sapling,
};

function predict(world: World, action: Action, cell: Cell, held: StackId | undefined): Prediction | undefined {
  const current = world.get(...cell);
  let block: BlockId | undefined;
  switch (action) {
    case 'dig': block = current === BlockId.AppleLeaves ? BlockId.Leaves : BlockId.Air; break;
    case 'place': block = held as BlockId | undefined; break;
    case 'plant': block = held === undefined ? undefined : plants[held]; break;
    case 'help': {
      const crop = cropOf(current);
      if (crop && crop.kind !== 'apple' && crop.stage < 3) block = cropBlock(crop.kind, crop.stage + 1);
      break;
    }
    default:
  }
  return block === undefined || block === current ? undefined : { cell, block };
}

export class VisitorSession {
  private readonly recovery = new VisitRecovery(() => this.stop('connection'));
  private hostHidden = false;
  private hidden = false;
  private view: Pick<Extract<Message, { type: 'creatures' }>, 'rows' | 'stars' | 'arch' | 'tree'> = {
    rows: [], stars: 0, arch: null, tree: null,
  };
  private phase: Phase = 'joining';
  private reason: Failure | null = null;
  private stage?: Snapshot;
  private generated?: Promise<World>;
  private copy: World | null = null;
  private visitorBag = new Inventory();
  private visitorFeet: Cell | null = null;
  private box?: Bounds;
  private finishingSnapshot = false;
  private patchIndex = 0;
  private actionId = 0;
  private moveId = 0;
  private latestPosition = 0;
  private pending?: { id: number; prediction?: Prediction };
  private result: Result | null = null;
  private hostPose: Pose | null = null;
  private timeout?: ReturnType<typeof setTimeout>;
  private actionTimeout?: ReturnType<typeof setTimeout>;
  private readonly unsubscribe: (() => void)[] = [];
  private notifyClosed!: () => void;
  private readonly closed = new Promise<void>(resolve => { this.notifyClosed = resolve; });

  constructor(private readonly options: Options) {
    this.deadline(20_000);
    this.subscribe(options.transport.onClose(() => this.linkLost()));
    if (options.transport.onLink) this.subscribe(options.transport.onLink(online => {
      if (this.phase !== 'ready') return;
      this.recovery.change(online);
      if (online && this.phase === 'ready') {
        this.visibility(this.hidden);
        if (this.pending) this.waitForAction();
      } else clearTimeout(this.actionTimeout);
      this.options.onUpdate?.();
    }));
    this.subscribe(options.transport.onMessage(wire => this.receive(wire)));
    if (this.phase === 'joining') {
      void this.send({ type: 'hello', session: options.sessionId, build: options.build }).catch(() => this.stop('closed'));
    }
  }

  get state(): Phase { return this.phase; }
  get failure(): Failure | null { return this.reason; }
  get world(): World | null { return this.phase === 'ready' ? this.copy : null; }
  get bag(): Pick<Inventory, 'count' | 'slots'> { return this.visitorBag; }
  get feet(): Cell | null { return this.visitorFeet && [...this.visitorFeet]; }
  get moveAcknowledged(): number { return this.latestPosition; }
  get lastResult(): Result | null { return this.result && { ...this.result }; }
  get host(): Pose | null { return this.hostPose; }
  get creatures(): readonly Creature[] { return this.view.rows; }
  get scenery(): Pick<typeof this.view, 'stars' | 'arch' | 'tree'> { return this.view; }
  get resting(): 'connection' | 'hidden' | null {
    return this.recovery.waiting ? 'connection' : this.hostHidden ? 'hidden' : null;
  }
  private get playing(): boolean { return this.phase === 'ready' && !this.resting && !this.hidden; }

  visibility(hidden: boolean): void {
    this.hidden = hidden;
    if (this.phase === 'ready' && !this.recovery.waiting) {
      void this.send({ type: 'hidden', hidden }).catch(() => this.linkLost());
    }
  }

  get predictionCell(): Cell | undefined { return this.pending?.prediction?.cell; }

  showHero(hero: HeroId): void {
    if (this.phase === 'ready') void this.send({ type: 'hero', hero }).catch(() => this.stop('closed'));
  }

  async leave(): Promise<void> {
    if (this.phase !== 'ready') { this.close(); return; }
    const limit = setTimeout(() => this.close(), 1000);
    void this.send({ type: 'end', reason: 'closed' }).catch(() => this.close());
    try { await this.closed; }
    finally { clearTimeout(limit); this.close(); }
  }

  displayBlock(cell: Cell): BlockId {
    const prediction = this.pending?.prediction;
    if (prediction && prediction.cell.every((n, i) => cell[i] === n)) return prediction.block;
    return this.world?.get(...cell) ?? BlockId.Air;
  }

  move(feet: Cell, heading: number): boolean {
    if (!this.playing || !this.box || !isFeet(feet, this.box) || !(Math.abs(heading) <= 2 * Math.PI)) return false;
    void this.send({ type: 'move', id: ++this.moveId, feet, heading }).catch(() => this.linkLost());
    return true;
  }

  request(action: Action, cell: Cell, held?: StackId): boolean {
    const world = this.world;
    if (!this.playing || !world || this.pending || !this.box || !isCell(cell, this.box)) return false;
    return this.ask({ type: 'intent', id: this.actionId + 1, action, cell,
      ...(held === undefined ? {} : { held }) }, predict(world, action, [...cell], held));
  }

  pet(creature: PetType, target: number): boolean {
    if (!this.playing || this.pending) return false;
    return this.ask({ type: 'pet', id: this.actionId + 1, creature, target });
  }

  private ask(message: Extract<Message, { type: 'intent' | 'pet' }>, prediction?: Prediction): boolean {
    let wire: string;
    try { wire = encode(message, this.box); }
    catch { return false; }
    this.actionId = message.id;
    this.pending = { id: message.id, prediction };
    this.waitForAction();
    void this.options.transport.send(wire).catch(() => this.linkLost());
    this.options.onUpdate?.();
    return true;
  }

  close(): void { this.stop('closed'); }

  private waitForAction(): void {
    clearTimeout(this.actionTimeout);
    this.actionTimeout = setTimeout(() => this.stop('timeout'), 20_000);
  }

  private linkLost(): void {
    if (this.phase === 'ready' && this.options.transport.onLink) {
      this.recovery.change(false);
      clearTimeout(this.actionTimeout);
      this.options.onUpdate?.();
    } else this.stop('closed');
  }

  private subscribe(unsubscribe: () => void): void {
    if (this.phase === 'closed') unsubscribe();
    else this.unsubscribe.push(unsubscribe);
  }

  private async send(message: Message): Promise<void> {
    await this.options.transport.send(encode(message, this.box));
  }

  private deadline(ms: number): void {
    clearTimeout(this.timeout);
    this.timeout = setTimeout(() => this.stop('timeout'), ms);
  }

  private stop(reason: Failure): void {
    if (this.phase === 'closed') return;
    this.phase = 'closed';
    this.reason = reason;
    this.recovery.clear();
    clearTimeout(this.timeout);
    clearTimeout(this.actionTimeout);
    for (const unsubscribe of this.unsubscribe.splice(0)) unsubscribe();
    this.pending = undefined;
    this.stage = undefined;
    this.generated = undefined;
    this.copy = null;
    if (reason === 'travel') {
      // Let the acknowledgement cross before closing the channel. The host can close it sooner.
      setTimeout(() => this.options.transport.close(), 1000);
    } else this.options.transport.close();
    this.notifyClosed();
    this.options.onUpdate?.();
  }

  private receive(wire: string): void {
    if (this.phase === 'closed') return;
    const message = decode(wire, this.box);
    if (!message) return;
    if (message.type === 'end') {
      if (message.reason === 'travel') void this.send({ type: 'travel-ok' }).catch(() => {});
      this.stop(message.reason);
      return;
    }
    if (this.phase === 'joining' && message.type === 'snapshot') {
      if (message.build !== this.options.build) { this.stop('build'); return; }
      this.box = landBounds(message.land);
      this.phase = 'loading';
      this.stage = new Snapshot(message);
      this.deadline(60_000);
      const generate = this.options.generate ?? generateVisit;
      this.generated = Promise.resolve().then(() => generate(message));
      void this.generated.catch(() => this.stop('snapshot'));
    } else if (this.phase === 'loading' && message.type === 'snapshot-edits') {
      if (!this.stage || this.finishingSnapshot || !this.stage.append(message.index, message.edits)) this.stop('snapshot');
    } else if (this.phase === 'loading' && message.type === 'snapshot-end') {
      if (this.finishingSnapshot) { this.stop('snapshot'); return; }
      this.finishingSnapshot = true;
      void this.complete(message.checksum).catch(() => this.stop('snapshot'));
    } else if (this.phase === 'ready' && message.type === 'host-pose') {
      const { x, y, z, heading, hero } = message;
      this.hostPose = { x, y, z, heading, hero };
    } else if (this.phase === 'ready' && message.type === 'creatures') {
      this.view = message;
      this.hostPose = message.pose;
    } else if (this.phase === 'ready' && message.type === 'hidden') {
      this.hostHidden = message.hidden;
    } else if (message.type === 'patch' && this.copy) {
      if (message.index !== this.patchIndex++ || message.edits.some(edit => !this.copy!.inBounds(edit[0], edit[1], edit[2]))) {
        this.stop('snapshot');
        return;
      }
      for (const [x, y, z, id] of message.edits) this.copy.set(x, y, z, id);
    } else if (this.phase === 'loading' && message.type === 'ready' && this.copy) {
      if (message.patches !== this.patchIndex) { this.stop('snapshot'); return; }
      this.phase = 'ready';
      clearTimeout(this.timeout);
    } else if (this.phase === 'ready' && message.type === 'position') {
      if (message.id <= this.latestPosition || message.id > this.moveId) return;
      this.latestPosition = message.id;
      this.visitorFeet = message.feet;
    } else if (this.phase === 'ready' && message.type === 'result') {
      if (message.id !== this.pending?.id) return;
      if (message.patches !== this.patchIndex) { this.stop('snapshot'); return; }
      clearTimeout(this.actionTimeout);
      this.pending = undefined;
      this.result = { id: message.id, accepted: message.accepted };
      this.visitorBag = new Inventory();
      for (const [id, count] of message.bag) this.visitorBag.add(id, count);
    }
    this.options.onUpdate?.();
  }

  private async complete(checksum: number): Promise<void> {
    const world = await this.generated;
    if (this.phase !== 'loading') return;
    const snapshot = this.stage;
    if (!snapshot || !world || !snapshot.assemble(world, checksum)) { this.stop('snapshot'); return; }
    this.visitorFeet = [...snapshot.header.feet];
    this.copy = world;
    this.stage = undefined;
    this.generated = undefined;
    await this.send({ type: 'snapshot-ok' });
  }
}
