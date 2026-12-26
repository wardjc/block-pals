import { PAD_KEY } from '../input/mapping';
import { HERO_KEY } from '../render/heroSetting';

const VISIT_SETTINGS = [HERO_KEY, PAD_KEY, 'blockpals.sound.v1'];

export class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number { return this.values.size; }
  key(index: number): string | null { return [...this.values.keys()][index >>> 0] ?? null; }
  getItem(key: string): string | null { return this.values.get(String(key)) ?? null; }
  setItem(key: string, value: string): void { this.values.set(String(key), String(value)); }
  removeItem(key: string): void { this.values.delete(String(key)); }
  clear(): void { this.values.clear(); }
}

export function visitStorage(source: Pick<Storage, 'getItem'> | null): Storage {
  const memory = new MemoryStorage();
  for (const key of VISIT_SETTINGS) {
    try {
      const value = source?.getItem(key);
      if (value != null) memory.setItem(key, value);
    } catch { /* Settings are optional when storage is blocked. */ }
  }
  return memory;
}
