import { describe, expect, test } from 'vitest';
import { SPEED_KEY, SPEED_SECONDS, SpeedLog, type SpeedFrame, type SpeedPlace } from '../../src/game/speedLog';

const f = (frameMs: number, over: Partial<SpeedFrame> = {}): SpeedFrame => ({ frameMs, workMs: 5, triangles: 20_000, draws: 60, view: 64, ...over });
const run = (log: SpeedLog, place: SpeedPlace, n: number, frame: SpeedFrame): void => { for (let i = 0; i < n; i++) log.frame(place, frame); };
function memory(): Storage {
  const m = new Map<string, string>();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: k => { m.delete(k); }, clear: () => m.clear(), key: () => null, get length() { return m.size; } };
}

describe('the speed log', () => {
  test('says nothing until a second has been played, then gives averages', () => {
    const log = new SpeedLog(null);
    run(log, 'home', 20, f(40));
    expect(log.report('home')).toBeNull();
    run(log, 'home', 40, f(40));
    expect(log.report('home')).toMatchObject({ seconds: 2, fps: 25, jerks: 0, worstMs: 40, workMs: 5, triangles: 20_000, draws: 60, view: 64 });
  });

  test('counts jerks and the longest frame', () => {
    const log = new SpeedLog(null);
    log.pause(); log.frame('home', f(20));
    log.frame('home', f(180));
    run(log, 'home', 45, f(20));
    expect(log.report('home')).toMatchObject({ jerks: 1, worstMs: 180 });
  });

  test('ignores the frame across a menu and time away', () => {
    const log = new SpeedLog(null);
    log.frame('home', f(900));
    log.frame('home', f(5000));
    run(log, 'home', 25, f(20));
    log.pause();
    log.frame('home', f(800));
    run(log, 'home', 30, f(20));
    expect(log.report('home')).toMatchObject({ fps: 50, jerks: 0, worstMs: 20 });
  });

  test('keeps places apart and only the last half minute', () => {
    const log = new SpeedLog(null);
    run(log, 'home', 26, f(40));
    run(log, 'town', 10 * 40, f(100));
    run(log, 'town', 50 * SPEED_SECONDS, f(20));
    expect(log.report('home')!.fps).toBeCloseTo(25);
    expect(log.report('town')).toMatchObject({ seconds: SPEED_SECONDS, fps: 50 });
    expect(log.report('islands')).toBeNull();
  });

  test('survives the reload at the arch, and damaged or blocked storage', () => {
    const storage = memory();
    const log = new SpeedLog(storage);
    run(log, 'home', 60, f(40));
    log.save();
    expect(new SpeedLog(storage).report('home')).toEqual(log.report('home'));
    for (const bad of ['{', 'null', '[]', '{"home":[[0,0,0,0,0,0,0,0],[1,2],"x",null]}', '{"home":7}']) {
      storage.setItem(SPEED_KEY, bad);
      expect(new SpeedLog(storage).report('home')).toBeNull();
    }
    const blocked = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } } as unknown as Storage;
    expect(() => new SpeedLog(blocked).save()).not.toThrow();
  });
});
