import { describe, expect, it } from 'vitest';
import { decidePwaUpdate, shouldHoldPwaLoading, type PwaUpdateContext } from '../../src/game/pwaUpdatePolicy';

const startup: PwaUpdateContext = {
  status: 'waiting',
  starting: true,
  interacted: false,
  hidden: false,
  hiddenSaveSucceeded: false,
  blockingOverlay: false,
};

describe('PWA update policy', () => {
  it('applies during untouched loading, including the initial character picker', () => {
    expect(decidePwaUpdate(startup)).toBe('apply');
  });

  it('defers during startup after input or after the game is ready to play', () => {
    expect(decidePwaUpdate({ ...startup, interacted: true })).toBeNull();
    expect(decidePwaUpdate({ ...startup, starting: false })).toBeNull();
  });

  it('applies in the background after a successful save', () => {
    expect(decidePwaUpdate({
      ...startup, starting: false, interacted: true, hidden: true, hiddenSaveSucceeded: true,
    })).toBe('apply');
  });

  it('defers if the hidden save failed, even during loading', () => {
    expect(decidePwaUpdate({ ...startup, hidden: true })).toBeNull();
  });

  it('protects unsaved overlays even after a successful hidden save', () => {
    expect(decidePwaUpdate({
      ...startup, hidden: true, hiddenSaveSucceeded: true, blockingOverlay: true,
    })).toBeNull();
    expect(decidePwaUpdate({ ...startup, blockingOverlay: true })).toBeNull();
  });

  it('rechecks safety once the new worker takes control', () => {
    const controlling = { ...startup, status: 'controlling' } as const;
    expect(decidePwaUpdate(controlling)).toBe('reload');
    expect(decidePwaUpdate({ ...controlling, interacted: true })).toBeNull();
    expect(decidePwaUpdate({
      ...controlling, starting: false, hidden: true, hiddenSaveSucceeded: true,
    })).toBe('reload');
    expect(decidePwaUpdate({
      ...controlling, starting: false, hiddenSaveSucceeded: true,
    })).toBeNull();
  });

  it.each(['current', 'installing', 'activating', 'reloading'] as const)('takes no action while %s', status => {
    expect(decidePwaUpdate({ ...startup, status })).toBeNull();
  });
});

describe('PWA startup loading policy', () => {
  it('holds for an unconfirmed check only while the initial check is pending', () => {
    const current = { ...startup, status: 'current' } as const;
    expect(shouldHoldPwaLoading(current, true, true, 15_000)).toBe(true);
    expect(shouldHoldPwaLoading(current, true, false, 15_000)).toBe(false);
  });

  it.each(['installing', 'waiting', 'activating', 'controlling', 'reloading'] as const)(
    'holds while %s within the startup deadline',
    status => {
      const context = { ...startup, status };
      expect(shouldHoldPwaLoading(context, true, false, 1)).toBe(true);
      expect(shouldHoldPwaLoading(context, true, false, 0)).toBe(false);
    },
  );

  it('releases the loading picture offline or if applying at startup is unsafe', () => {
    expect(shouldHoldPwaLoading(startup, false, true, 15_000)).toBe(false);
    expect(shouldHoldPwaLoading({ ...startup, interacted: true }, true, false, 15_000)).toBe(false);
    expect(shouldHoldPwaLoading({ ...startup, blockingOverlay: true }, true, false, 15_000)).toBe(false);
  });
});
