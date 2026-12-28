import { expect, it } from 'vitest';
import { COMPANION_LINES } from '../../src/content/companions';
import { spokenLines } from '../../src/content/spoken';
import { COMPANION_IDS } from '../../src/render/companions';

it('has one short, gentle line for each companion, all spoken by Pip', () => {
  expect(Object.keys(COMPANION_LINES)).toEqual([...COMPANION_IDS]);
  for (const id of COMPANION_IDS) {
    const { line } = COMPANION_LINES[id];
    expect(line.split(/\s+/).length).toBeLessThanOrEqual(12);
    expect(line).not.toMatch(/\b(scary|dark|afraid|hurt|lost|read|color)\b/i);
    expect(spokenLines().pip).toContain(line);
  }
});
