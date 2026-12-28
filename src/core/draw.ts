/** Small helpers over a seeded source of numbers in [0, 1), shared by the puzzle generators. */

export type Rng = () => number;

export function unit(rng: Rng): number {
  const r = rng();
  return r >= 0 && r < 1 ? r : 0; // a bad source can never push an index out of range
}

export function int(rng: Rng, lo: number, hi: number): number {
  return lo + Math.floor(unit(rng) * (hi - lo + 1));
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(unit(rng) * items.length)]!;
}

export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(unit(rng) * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** `n` distinct values from `items`, in random order. */
export function some<T>(rng: Rng, items: readonly T[], n: number): T[] {
  return shuffle(rng, items).slice(0, n);
}
