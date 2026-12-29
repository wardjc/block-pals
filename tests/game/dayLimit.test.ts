import { describe, expect, test } from 'vitest';
import { DayLimit, WARN_MS } from '../../src/game/dayLimit';

const at = (left: number | null, more = {}) => ({ left, ended: false, mayWarn: true, mayEnd: true, ...more });

describe('DayLimit', () => {
  test('does nothing with no daily play time', () => {
    expect(new DayLimit().next(at(null))).toBeNull();
  });

  test('warns once at five minutes, only when Pip may speak, and again after more time is given', () => {
    const d = new DayLimit();
    expect(d.next(at(WARN_MS + 1))).toBeNull();
    expect(d.next(at(WARN_MS, { mayWarn: false }))).toBeNull();
    expect(d.next(at(WARN_MS))).toBe('warn');
    expect(d.next(at(WARN_MS - 1000))).toBe('warn'); // it was not really said yet
    d.told();
    expect(d.next(at(WARN_MS - 2000))).toBeNull();
    d.next(at(2 * WARN_MS));
    expect(d.next(at(WARN_MS))).toBe('warn');
  });

  test('ends only when he is not in the middle of something', () => {
    const d = new DayLimit();
    expect(d.next(at(0, { mayEnd: false }))).toBeNull();
    expect(d.next(at(0))).toBe('end');
  });

  test('stays ended until there is time again or the limit is turned off', () => {
    const d = new DayLimit();
    expect(d.next(at(0, { ended: true }))).toBeNull();
    expect(d.next(at(1000, { ended: true }))).toBe('resume');
    expect(d.next(at(null, { ended: true }))).toBe('resume');
  });
});
