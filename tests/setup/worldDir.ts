import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext { worldDir: string }
}

/** One empty folder per run for the worlds the tests share (see sharedWorlds.ts), so a kept world is never from older code. */
export default function setup(project: TestProject): () => void {
  const dir = mkdtempSync(join(tmpdir(), 'block-pals-worlds-'));
  project.provide('worldDir', dir);
  // Watch mode reruns in the same process: start again from the changed code.
  project.onTestsRerun(async () => { for (const seed of [1234, 2026]) rmSync(join(dir, `${seed}.bin`), { force: true }); });
  return () => rmSync(dir, { recursive: true, force: true });
}
