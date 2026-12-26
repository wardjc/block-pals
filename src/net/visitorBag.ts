import { Inventory } from '../core/inventory';
import { isStackId, type StackId } from '../core/items';
import { BAD_VISITOR_KEY, inspectSave, SAVE_KEY, VISITOR_KEY } from '../core/save';

export { VISITOR_KEY };

type Counts = Record<number, number>;
type Merge = { before: Counts; after: Counts; left: Counts };
type Journal = { owed: Counts; active: Counts; merge?: Merge };

const entries = (counts: Counts): [StackId, number][] =>
  Object.entries(counts).map(([id, n]) => [Number(id) as StackId, n]);
const countsOf = (bag: Inventory): Counts => ({ ...bag.toJSON(), ...bag.itemsToJSON() });
const same = (a: Counts, b: Counts): boolean => JSON.stringify(a) === JSON.stringify(b);
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function validCounts(value: unknown): value is Counts {
  return isObject(value) && Object.entries(value).every(([key, count]) =>
    String(Number(key)) === key && isStackId(Number(key))
    && typeof count === 'number' && Number.isSafeInteger(count) && count > 0);
}

function combined({ owed, active }: Journal): Counts {
  const total = { ...owed };
  for (const [id, n] of entries(active)) {
    total[id] = (total[id] ?? 0) + n;
    if (!Number.isSafeInteger(total[id])) throw new Error('Visitor stack is too large');
  }
  return total;
}

function bagOf(data: NonNullable<ReturnType<typeof inspectSave>>['data']): Inventory {
  return Inventory.fromJSON(data.inventory, data.order, data.items, data.itemOrder);
}

function catchesUp(live: Inventory | undefined, merge: Merge): void {
  if (!live || !same(countsOf(live), merge.before)) return;
  for (const [id, count] of entries(merge.after)) live.add(id, count - (merge.before[id] ?? 0));
}

/** The host's ledger. Use one writer and recover an interrupted merge before ordinary autosaves. */
export class VisitorBag {
  private recording = false;
  private active: Counts = {};

  constructor(private readonly storage: Storage) {}

  begin(): boolean {
    if (this.recording) return false;
    try {
      const journal = this.recover();
      if (Object.keys(journal.active).length > 0) this.write({ owed: combined(journal), active: {} });
      this.active = {};
      this.recording = true;
      return true;
    } catch {
      return false;
    }
  }

  record(bag: Inventory): boolean {
    if (!this.recording && !this.begin()) return false;
    this.active = countsOf(bag);
    try {
      const journal = this.read();
      this.write({ owed: journal.owed, active: this.active });
      return true;
    } catch {
      // Keep the latest bag in memory so a failed write can be retried on leaving.
      return false;
    }
  }

  finish(): boolean {
    if (!this.recording) return true;
    try {
      const journal = this.read();
      this.write({ owed: combined({ owed: journal.owed, active: this.active }), active: {} });
      this.recording = false;
      this.active = {};
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Flush the current host save before calling this at disconnect. At boot call this before
   * reading the host bag or starting autosave. Both paths must use the same host Storage.
   *
   * The journal records the before/after bags before the atomic v3 setItem. If the page stops
   * before that write, v3 still has the before bag; if it stops after, v3 has the after bag and
   * recovery keeps only overflow. The receipt lives in this journal, so v3 needs no extra field.
   * The guarantee depends on exclusive writes through recovery. If another writer has replaced
   * v3 with a different bag, keep the full debt so an uncertain merge cannot cost items.
   */
  merge(live?: Inventory): boolean {
    if (!this.finish()) return false;
    try {
      const journal = this.recover(live);
      const total = combined(journal);
      if (Object.keys(total).length === 0) return true;
      const raw = this.storage.getItem(SAVE_KEY);
      const parsed = inspectSave(raw, [3]);
      if (raw === null || !parsed || parsed.skipped > 0) return false;

      const stored = bagOf(parsed.data);
      const before = countsOf(stored);
      if (live && !same(countsOf(live), before)) return false;
      const left: Counts = {};
      for (const [id, count] of entries(total)) {
        const remaining = count - stored.add(id, count);
        if (remaining > 0) left[id] = remaining;
      }
      const after = countsOf(stored);
      if (same(before, after)) return true;

      const merge = { before, after, left };
      // Work from the original JSON to preserve fields unrelated to the shared home/sky bag.
      const next = { ...JSON.parse(raw), inventory: stored.toJSON(), order: stored.order() };
      if (stored.itemOrder().length > 0) {
        next.items = stored.itemsToJSON();
        next.itemOrder = stored.itemOrder();
      }
      this.write({ owed: total, active: {}, merge });
      this.storage.setItem(SAVE_KEY, JSON.stringify(next));
      catchesUp(live, merge);
      this.write({ owed: left, active: {} });
      return true;
    } catch {
      return false;
    }
  }

  private recover(live?: Inventory): Journal {
    const journal = this.read();
    if (!journal.merge) return journal;
    const parsed = inspectSave(this.storage.getItem(SAVE_KEY), [3]);
    if (!parsed || parsed.skipped > 0) throw new Error('Cannot recover the visitor bag');
    const committed = same(countsOf(bagOf(parsed.data)), journal.merge.after);
    if (committed) catchesUp(live, journal.merge);
    const recovered = { owed: committed ? journal.merge.left : journal.owed, active: {} };
    this.write(recovered);
    return recovered;
  }

  private read(): Journal {
    const raw = this.storage.getItem(VISITOR_KEY);
    if (raw === null) return { owed: {}, active: {} };
    let value: unknown = null;
    try { if (raw.length <= 32_000) value = JSON.parse(raw); } catch { /* unreadable: set aside below */ }
    if (!isObject(value) || !validCounts(value.owed) || !validCounts(value.active)
      || (value.merge !== undefined && (!isObject(value.merge) || !validCounts(value.merge.before)
        || !validCounts(value.merge.after) || !validCounts(value.merge.left)))) {
      // Never readable again: keep it aside rather than refuse every visit from now on.
      this.storage.setItem(BAD_VISITOR_KEY, raw);
      this.storage.removeItem(VISITOR_KEY);
      return { owed: {}, active: {} };
    }
    return value as unknown as Journal;
  }

  private write(journal: Journal): void {
    if (!journal.merge && Object.keys(journal.owed).length === 0 && Object.keys(journal.active).length === 0) {
      this.storage.removeItem(VISITOR_KEY);
    } else {
      this.storage.setItem(VISITOR_KEY, JSON.stringify(journal));
    }
  }
}
