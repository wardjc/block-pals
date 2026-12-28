import { BLOCKS, BlockId } from '../core/blocks';
import { canPour } from '../core/bucket';
import { canPlant } from '../core/crops';
import { WEAPON_REACH, weaponDistance } from '../core/grumpRules';
import { FEEDS, isItemId, isWeapon, ItemId, ITEMS, type StackId } from '../core/items';
import type { Cell } from '../core/pathfind';
import { isStandable } from '../core/pathfind';
import { canCollect, canPlace, withinPickReach, withinReach } from '../core/placement';
import type { World } from '../core/world';
import type { HomeVillagerId } from '../content/villagers';

/** What a quick tap does (spec §7a): walk or build. A tap never digs. */
export type TapIntent =
  | { kind: 'walk'; to: Cell }
  | { kind: 'place'; cell: Cell }
  /** The empty bucket fills from the water here (a spring is scooped up). */
  | { kind: 'fill'; cell: Cell }
  /** The full bucket pours a spring into this (free) cell. */
  | { kind: 'pour'; cell: Cell }
  /** A seed or sapling goes into the soil at this (free) cell. */
  | { kind: 'plant'; cell: Cell }
  /** Water or sunshine for the plant in this cell (or a block of an apple tree). */
  | { kind: 'help'; cell: Cell }
  | { kind: 'feed'; animal: number }
  | { kind: 'pet'; animal: number }
  /** A friendly weapon selected and a grump within reach: the shot flies (no aiming, cannot miss). */
  | { kind: 'fire'; grump: number }
  /** A pat for a friend, with anything selected. Costs nothing. */
  | { kind: 'petFriend'; friend: number }
  /** Opens the wizard's screen (spec §7g). Costs nothing, places nothing. */
  | { kind: 'talk' }
  /** Opens a villager's card. Costs nothing, gives nothing, places nothing. */
  | { kind: 'villager'; who: HomeVillagerId }
  /** Willow's lost cat: a tap sends it home. */
  | { kind: 'cat' }
  /** The star arch: he goes to it and through, or Pip says how to light it. Costs nothing, places nothing. */
  | { kind: 'arch' }
  /** A closed treasure chest in reach: it opens (whatever is selected). Never builds against it. */
  | { kind: 'open'; cell: Cell }
  /** A closed chest out of reach: he walks beside it (never on top); a second tap opens it. */
  | { kind: 'walkNear'; block: Cell }
  | { kind: 'none' };

/** What a press and hold does (spec §7a): dig it, walk next to it, or nothing. */
export type HoldIntent =
  | { kind: 'dig'; cell: Cell }
  /** Too far: the game walks to a standable cell beside `block` (never on top of it). */
  | { kind: 'walkNear'; block: Cell }
  | { kind: 'none' };

const REACH = 3;
/** A quick tap on the wizard within this many blocks talks to him; farther walks over beside him. */
export const WIZARD_REACH = 4;
/** Walking over to the wizard stops at least this far from his middle (never inside him). */
export const WIZARD_KEEP_AWAY = 1.5;

const frontOf = ({ cell: c, normal: n }: { cell: Cell; normal: Cell }): Cell => [c[0] + n[0], c[1] + n[1], c[2] + n[2]];

/** An animal under the finger: its id, how far it is from the player, and (for walking over) its feet cell. */
export interface AnimalHit { id: number; dist: number; cell?: Cell }

/** The wizard under the finger: how far he is from the player, and his feet cell. */
export interface WizardHit { dist: number; cell: Cell }

/** A home villager under the finger: who, how far they are, and their feet cell. */
export interface VillagerHit { who: HomeVillagerId; dist: number; cell: Cell }

/** A grump or friend under the finger: its id, how far it is from the player, and its feet cell. */
export interface BodyHit { id: number; dist: number; cell: Cell; position?: { x: number; y: number; z: number } }

export interface TapExtras {
  grumpHit?: BodyHit | null;
  friendHit?: BodyHit | null;
  animalHit?: AnimalHit | null;
  wizardHit?: WizardHit | null;
  villagerHit?: VillagerHit | null;
  catHit?: { dist: number; cell: Cell } | null;
  /** The finger is on the star arch itself. */
  archHit?: boolean;
  /** The water under the finger, nearer than any block (only looked for with the empty bucket). */
  waterAt?: Cell | null;
  /** Whether a cell is a plant or part of an apple tree. Defaults to "the block is a plant". */
  plantAt?: (cell: Cell) => boolean;
}

/**
 * The standable cell to walk to when he taps the wizard from far away: at least 1.5 from the
 * wizard's middle, as near to him as possible (ties go to the cell nearer the player), on his floor.
 */
export function besideWizard(world: World, wizard: Cell, playerFeet: Cell): Cell {
  const [wx, wy, wz] = wizard;
  let best: Cell | null = null;
  let bestD = Infinity;
  let bestP = Infinity;
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      const d = Math.hypot(dx, dz);
      if (d < WIZARD_KEEP_AWAY) continue;
      const c: Cell = [wx + dx, wy, wz + dz];
      if (!isStandable(world, c)) continue;
      const p = Math.hypot(c[0] - playerFeet[0], c[2] - playerFeet[2]);
      if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && p < bestP)) { best = c; bestD = d; bestP = p; }
    }
  }
  return best ?? [wx, wy, wz - 2];
}

/** Tapping a grump from farther than the weapon's reach walks him to a spot at least this far from it. */
export const GRUMP_APPROACH = 6;

/**
 * The standable cell at least GRUMP_APPROACH from a grump (and within 8 of it, so a shot reaches),
 * nearest to the player. Null when there is none.
 */
export function approachCell(
  world: World, grump: Cell, playerFeet: Cell, target = { x: grump[0] + 0.5, y: grump[1], z: grump[2] + 0.5 },
): Cell | null {
  let best: Cell | null = null;
  let bestD = Infinity;
  for (let dx = -WEAPON_REACH; dx <= WEAPON_REACH; dx++) {
    for (let dz = -WEAPON_REACH; dz <= WEAPON_REACH; dz++) {
      const x = grump[0] + dx, z = grump[2] + dz;
      const d = Math.hypot(x + 0.5 - target.x, z + 0.5 - target.z);
      if (d < GRUMP_APPROACH || d > WEAPON_REACH) continue;
      for (const dy of [0, 1, -1]) {
        const y = grump[1] + dy;
        const p = Math.hypot(x - playerFeet[0], y - playerFeet[1], z - playerFeet[2]);
        if (p === 0 || p >= bestD || weaponDistance({ x: x + 0.5, y, z: z + 0.5 }, target) > WEAPON_REACH) continue;
        const c: Cell = [x, y, z];
        if (!isStandable(world, c)) continue;
        best = c;
        bestD = p;
      }
    }
  }
  return best;
}

/**
 * Quick tap. Order: (0) the wizard under the finger (in reach 4: talk, whatever is selected;
 * farther: walk to a cell beside him); (1) an animal under the finger (in reach: feed with any food selected, else
 * pet; farther: walk next to it); (2) a plant or apple tree: in reach it is helped, farther the
 * player walks to the plant's own cell (plants are walkable); (3) a seed selected and room to
 * plant: plant in reach, walk otherwise; (4) with the hand walk to the cell in front of the tapped
 * face; the empty bucket fills from water under the finger (after any chest) and the full one pours where a
 * block would go; with a block build on the tapped face if within reach and there is room, otherwise walk.
 * A closed treasure chest (plan Task 19) comes first among the blocks: in pick reach it opens,
 * whatever is selected, and is never built against; farther, he walks beside it. An open chest is
 * an ordinary block. A tap never digs or harvests.
 */
export function resolveTap(
  hit: { cell: Cell; normal: Cell } | null,
  selected: StackId | 'hand',
  playerFeet: Cell,
  world: World,
  occupied: Cell[],
  extras: TapExtras = {},
): TapIntent {
  const wizard = extras.wizardHit;
  if (wizard) {
    return wizard.dist <= WIZARD_REACH ? { kind: 'talk' } : { kind: 'walk', to: besideWizard(world, wizard.cell, playerFeet) };
  }
  const villager = extras.villagerHit;
  if (villager) {
    return villager.dist <= WIZARD_REACH ? { kind: 'villager', who: villager.who } : { kind: 'walk', to: besideWizard(world, villager.cell, playerFeet) };
  }
  const cat = extras.catHit;
  if (cat) return cat.dist <= WIZARD_REACH ? { kind: 'cat' } : { kind: 'walk', to: besideWizard(world, cat.cell, playerFeet) };
  if (extras.archHit) return { kind: 'arch' };
  const friend = extras.friendHit;
  if (friend) return { kind: 'petFriend', friend: friend.id };
  const grump = extras.grumpHit;
  if (grump) {
    // Only a grump takes a weapon's shot; everything else just walks him over (never builds, feeds or plants).
    if (selected !== 'hand' && isWeapon(selected) && grump.dist <= WEAPON_REACH) return { kind: 'fire', grump: grump.id };
    const to = approachCell(world, grump.cell, playerFeet, grump.position);
    if (to) return { kind: 'walk', to };
    return { kind: 'none' };
  }
  const animal = extras.animalHit;
  if (animal) {
    if (animal.dist <= REACH) {
      return FEEDS.includes(selected as never) ? { kind: 'feed', animal: animal.id } : { kind: 'pet', animal: animal.id };
    }
    if (animal.cell) return { kind: 'walk', to: animal.cell };
  }
  const water = selected === ItemId.Bucket ? extras.waterAt : null;
  if (!hit && !water) return { kind: 'none' };
  if (hit && world.get(...hit.cell) === BlockId.Chest) {
    return withinPickReach(world, playerFeet, hit.cell) ? { kind: 'open', cell: hit.cell } : { kind: 'walkNear', block: hit.cell };
  }
  if (water) return withinReach(playerFeet, water) ? { kind: 'fill', cell: water } : { kind: 'walk', to: water };
  if (!hit) return { kind: 'none' };
  const front = frontOf(hit);
  const isPlant = extras.plantAt ?? ((c: Cell) => BLOCKS[world.get(...c)].plant !== undefined);
  if (isPlant(hit.cell)) {
    return withinReach(playerFeet, hit.cell) ? { kind: 'help', cell: hit.cell } : { kind: 'walk', to: hit.cell };
  }
  if (selected !== 'hand' && isItemId(selected) && ITEMS[selected].kind === 'seed' && canPlant(world, front, occupied)) {
    return withinReach(playerFeet, front) ? { kind: 'plant', cell: front } : { kind: 'walk', to: front };
  }
  if (selected === ItemId.FullBucket && withinReach(playerFeet, hit.cell) && canPour(world, front, occupied)) {
    return { kind: 'pour', cell: front };
  }
  if (selected !== 'hand' && !isItemId(selected) && withinReach(playerFeet, hit.cell) && canPlace(world, front, occupied, selected)) {
    return { kind: 'place', cell: front };
  }
  return { kind: 'walk', to: front };
}

/**
 * Press and hold, whichever slot is selected. Blocks that can't be dug (air, water, bedrock,
 * the block under his or Pip's feet) give none, so the ring never starts. A diggable block
 * within reach (3, Chebyshev from the feet cell) digs; one further away walks beside it.
 */
export function resolveHold(
  hit: { cell: Cell; normal: Cell } | null,
  playerFeet: Cell,
  world: World,
  occupied: Cell[],
  onAnimal = false,
): HoldIntent {
  // A finger on an animal or the wizard does nothing, and never digs the ground behind it.
  if (!hit || onAnimal) return { kind: 'none' };
  const [x, y, z] = hit.cell;
  if (!world.inBounds(x, y, z) || !canCollect(world, hit.cell)) return { kind: 'none' };
  const standers = [playerFeet, ...occupied];
  if (standers.some(([sx, sy, sz]) => sx === x && sy === y + 1 && sz === z)) return { kind: 'none' };
  if (!withinPickReach(world, playerFeet, hit.cell)) return { kind: 'walkNear', block: hit.cell };
  return { kind: 'dig', cell: hit.cell };
}

export function createDebouncer(ms = 150): (key: string, now: number) => boolean {
  const lastAllowed = new Map<string, number>();
  return (key, now) => {
    const last = lastAllowed.get(key);
    if (last !== undefined && now - last < ms) return false;
    lastAllowed.set(key, now);
    return true;
  };
}
