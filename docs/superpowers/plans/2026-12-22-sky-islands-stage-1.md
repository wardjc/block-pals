# Sky Islands Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An arch lit by Star blocks won leads to an explorable land of floating islands with friendly dinosaurs.

**Architecture:** The land is chosen at boot from a marker key, and travel is save, mark, reload. The sky generator
returns the existing `GeneratedWorld` shape with empty village, tower and caves layouts. The sky has its own save key
and shares only the bag, through v3.

**Tech Stack:** TypeScript strict, Three.js, Vitest, Playwright, Vite.

**Spec:** docs/superpowers/specs/2026-12-22-sky-islands.md

## Global Constraints
- Public repo: never write a child's name; say "our player" or "he". British English.
- `blockpals.save.v1` and `blockpals.save.v2` are never written or removed (except the existing grown-ups reset).
- The home world from `generateWorld` stays byte-identical, and `GEN_VERSION` stays 4.
- Never scary, never dark, nothing lost, no reading needed. No new dependencies.
- Each Pip LineKey needs exactly 4 variants, an icon and a HELD_KEYS entry; never tap/click/touch, "Look, a",
  "I can see", Nearly, Almost.

## Review Focus
- Closing the app mid-travel: opens in one land or the other, with the bag and both worlds whole.
- Storage full while in the sky: neither key ends up ahead of the other.
- A second, stale home tab: Star counts and Star blocks are not lowered.
- He digs or builds around the arrival spot or return arch: he can still arrive safely and go home.
- A bag with full Star stacks: the prize skips them and nothing crashes.

### Task 1: Prize order and unlock
**Files:** Modify `src/game/wizardTrade.ts`; Create `src/core/skyGate.ts`; Test `tests/core/skyGate.test.ts`, existing wizardTrade tests
**Interfaces:** Produces `starsWon(w: WizardState): boolean[]` (STAR_BLOCKS order), `skyOpen(w: WizardState): boolean`
- [ ] Failing tests: eight star `puzzleReward` calls from a new state give eight different kinds and `skyOpen` true, even when he holds or has used some; seven give false; a full stack is skipped; everyday prizes unchanged.
- [ ] Implement: star track calls `rewardKind` by won count, skipping kinds whose held count is at the cap.
- [ ] Tests pass; commit.

### Task 2: Sky generator
**Files:** Create `src/core/sky.ts`; Modify `src/core/blocks.ts` (Cloud, diggable; CloudFloor, unbreakable), atlas and tiles, `src/render/genWorker.ts`; Test `tests/core/sky.test.ts`
**Interfaces:** Consumes `SKY_WORLD` and `SKY_GEN` from `src/core/bounds.ts`. Produces `generateSky(seed: number): GeneratedWorld & { sky: SkyLayout }`,
`SkyLayout { arch: Cell3; islands: {id: string; centre: Cell3; radius: number}[]; dinoSpawns: Cell3[] }`; `generateAsync(seed, opts)` gains `opts.land?: 'home' | 'sky'`
- [ ] Failing tests over seeds 1, 2, 2026, 237, 560: deterministic; at least 6 islands; the real pathfinder's step rules reach every island centre from spawn and reach spawn from the cloud floor; CloudFloor covers every column and cannot be dug; every dino spawn is standable; empty edits; `generateWorld(2026)` buffer hash unchanged from before this task.
- [ ] Implement, tests pass, commit.

### Task 3: Sky saves
**Files:** Create `src/core/skySave.ts`; Modify `src/core/save.ts`, `src/core/saveTransfer.ts`; Test `tests/core/skySave.test.ts`, saveTransfer tests
**Interfaces:** Produces `SKY_KEY`, `LAND_KEY`, `type Land = 'home' | 'sky'`, `readLand(storage, wizard): Land`, `setLand(storage, land): boolean`,
`readSky(storage): SkySave | null`, `storeSky(storage, sky: SkySave, home: SaveData, bag: Inventory): boolean`
- [ ] Failing tests for every line of the spec's Saves section, including: all home fields deep-equal after ten sky saves; v3 write throwing restores the old sky value; damaged and newer sky saves; reset clears sky and land; new bundles round-trip the sky save; old bundles still import.
- [ ] Implement by reusing the existing edit, crop and tree validation (export it from save.ts); tests pass; commit.

### Task 4: Arch and travel
**Files:** Create `src/render/skyArch.ts`, `src/game/travel.ts`; Modify `src/main.ts`, `src/content/lines.ts`, `src/game/speechPolicy.ts`; Test `tests/render/skyArch.test.ts`, `tests/game/travel.test.ts`, `e2e/sky.spec.ts`
**Interfaces:** Consumes Tasks 1 to 3. Produces `SkyArch` (`setStars(boolean[])`, `place(cell)`, `update(seconds)`), `travel(deps: { save(): boolean; mark(): boolean; fade(): Promise<void>; reload(): void }): Promise<boolean>`
- [ ] Failing unit tests: a second call during travel does nothing; failed save or mark means no reload and returns false; the arch spot is near the tower, off the door route, and moves aside for built blocks.
- [ ] Failing e2e: seven stars, the arch stays shut and Pip speaks; eight stars, travel to the sky, dig one block, reload, still in the sky with the hole; travel home, the bag has the block and the home edits are identical; build over the arrival spot, then arrive safely.
- [ ] Implement. In the sky, skip village, tower, herd, grumps, Christmas tree, Home button and horizon. Lines `archUnlit`, `archReady`, `skyHello`. Tests pass; commit.

### Task 5: Dinosaurs
**Files:** Create `src/render/dinos.ts` (artwork: Astra 6.3), `src/game/dinos.ts`; Modify `src/main.ts`; Test `tests/game/dinos.test.ts`
**Interfaces:** Produces `makeDino(kind: 'longneck' | 'threehorn' | 'plateback', variant: number): THREE.Group` (feet at y 0, facing +z, at most 1.8 tall, one merged mesh per moving part), `DinoHerd` using `src/game/wander.ts`
- [ ] Failing tests: 10 simulated minutes, no dino leaves its island or stands in a block; digging under one resettles it; a pet emits one event.
- [ ] Implement with pet hearts, a soft noise and the line `dinoHello`; tests pass; commit.

### Task 6: Checks
- [ ] Voice clips, type-check, build, full unit and browser runs, screenshots of the arch (3 lit, 8 lit), islands and dinosaurs, independent review. Ask the parent before merging: v3 is written from new code.
