import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TravelDeps } from '../../src/game/travel';

let mod: typeof import('../../src/game/travel');
beforeEach(async () => { vi.resetModules(); mod = await import('../../src/game/travel'); });

function deps(over: Partial<TravelDeps> = {}): { log: string[]; d: TravelDeps } {
  const log: string[] = [];
  const note = <T>(name: string, v: T) => () => { log.push(name); return v; };
  return { log, d: { fade: note('fade', Promise.resolve()), save: note('save', true), mark: note('mark', true), reload: note('reload', undefined), ...over } };
}

describe('travel', () => {
  it('fades, saves, marks, then reloads, in that order', async () => {
    const { log, d } = deps();
    expect(await mod.travel(d)).toBe(true);
    expect(log).toEqual(['fade', 'save', 'mark', 'reload']);
  });
  it('a second call during travel, or after it left, does nothing', async () => {
    const a = deps(), b = deps();
    const first = mod.travel(a.d);
    expect(await mod.travel(b.d)).toBe(false);
    expect(await first).toBe(true);
    expect(await mod.travel(b.d)).toBe(false);
    expect(b.log).toEqual([]);
  });
  it('a failed save never marks or reloads, and he may try again', async () => {
    const { log, d } = deps({ save: () => false });
    expect(await mod.travel(d)).toBe(false);
    expect(log).toEqual(['fade']);
    expect(await mod.travel(deps().d)).toBe(true);
  });
  it('a failed mark, or anything that throws, means no reload', async () => {
    const reload = vi.fn();
    expect(await mod.travel(deps({ mark: () => false, reload }).d)).toBe(false);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await mod.travel(deps({ save: () => { throw new Error('x'); }, reload }).d)).toBe(false);
    expect(await mod.travel(deps({ fade: () => Promise.reject(new Error('busy')), reload }).d)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('ArchWalk', () => {
  it('goes through once, when the walk has brought him there', () => {
    const w = new mod.ArchWalk();
    expect(w.update(1, 0, false)).toBe(false); // never asked
    w.want();
    expect(w.update(0.1, 6, true)).toBe(false);
    expect(w.update(0.1, 1.5, true)).toBe(true);
    expect(w.update(0.1, 1.5, true)).toBe(false);
  });
  it('stopped within reach counts; stopped far away gives up at home but still takes him home from the sky', () => {
    const near = new mod.ArchWalk();
    near.want();
    expect(near.update(0.3, 2.8, false)).toBe(true);
    const home = new mod.ArchWalk();
    home.want();
    expect(home.update(0.3, 9, false)).toBe(false);
    expect(home.waiting).toBe(false);
    const sky = new mod.ArchWalk(true);
    sky.want();
    expect(sky.update(0.1, Infinity, false)).toBe(false);
    expect(sky.update(0.2, Infinity, false)).toBe(true);
  });
  it('is forgotten when he does something else', () => {
    const w = new mod.ArchWalk(true);
    w.want();
    w.cancel();
    expect(w.update(1, 0, false)).toBe(false);
  });
});

it('the arrival note is read once, and blocked storage is harmless', () => {
  const m = new Map<string, string>();
  const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } } as unknown as Storage;
  expect(mod.takeArrival(s)).toBe(false);
  mod.noteArrival(s);
  expect([mod.takeArrival(s), mod.takeArrival(s)]).toEqual([true, false]);
  const bad = { getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); } } as unknown as Storage;
  mod.noteArrival(bad);
  expect([mod.takeArrival(bad), mod.takeArrival(null)]).toEqual([false, false]);
});
