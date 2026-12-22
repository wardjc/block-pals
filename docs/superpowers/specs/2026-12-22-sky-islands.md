# Sky islands with dinosaurs: a second land

Our player wins Star blocks from Orlo. Winning all eight kinds opens an arch to a second land:
floating islands where friendly dinosaurs live. Later stages add a town, a new wizard and new items.

## Decisions
- **Unlock:** all eight `STAR_BLOCKS` *won* (`wizard.starBlocks[id] >= 1`), not held. Derived, never stored
  separately; the counts already never go down. Wins made before this update count.
- **Star prize order:** a Star game gives the kind won fewest times (ties in fixed order), skipping full
  stacks. So eight Star wins with room in the bag always complete the set.
- **The arch at home:** beside Orlo's tower. Drawn, not blocks: no generator change, no edits, walk-through,
  and it moves aside if he builds on its spot (the Christmas tree's approach). Eight star shapes, each in its
  block's colour when won and pale when not. All lit: a soft gold-white shimmer fills it.
- **Travel:** he uses the arch (touch, click or pad); he walks to it, the white-gold fade plays, the game saves,
  the land marker changes and the page reloads into the other land. One land in memory at a time. An
  unfinished arch only makes Pip say how to light it. If saving fails, he stays where he is.
- **The sky land:** 128 x 68 x 128. A main island with the return arch, and at least five others joined by wide
  cloud bridges. Beneath is an unbreakable, solid cloud floor across the whole land, with cloud steps up to the
  main island, so he can never fall out of the world or be stuck. Bright, never dark. No caves or grumps.
- **Home button in the sky:** he can dig bridges and cloud steps away, so the Home button shows here too. It sets
  him down in front of the return arch, on safe ground, and stays in the sky. It hides only when he is within
  about 6 blocks of the arch and can walk to it.
- **Dinosaurs:** small, round, smiling, slow: long-neck, three-horn and plate-back. They wander on their islands,
  never step off, never chase, and can be petted (heart, happy noise). They cannot be hurt or lost.
- **Bag:** one bag for both lands. Blocks can be dug, placed and planted in the sky.

## Saves
- `blockpals.save.v3` keeps its format. In the sky it is rewritten with the stored home fields unchanged
  (edits, player, crops, trees, animals, friends, grumps, flags, gen, origin, `savedAt`) and only the bag
  (inventory, items, both orders) replaced. The unchanged `savedAt` lets home plants catch up on return.
- `blockpals.sky.v1` (new): version, gen, seed, edits, player, crops, trees, savedAt.
- `blockpals.land.v1` (new): `home` or `sky`, and it may carry a trip count (`sky:3`) that goes up each time he
  goes through the arch, so a tab that slept through a trip notices and reloads. A plain value is trip 0. Missing, damaged, or `sky` without the unlock means home.
- `blockpals.save.v1` and `.v2` are never written.
- Both keys are written together: sky first, then v3; if v3 is refused the previous sky value is put back.
- A damaged sky save is copied to `blockpals.sky.v1.bad` before it is replaced. A newer version is never overwritten.
- The grown-ups' save copy, restore and reset include the sky save. Old copies without one still restore, and
  restoring one leaves an existing sky save alone.

## Stages
1. Arch, explorable islands, dinosaurs (this plan). 2. Dino town and villagers. 3. New wizard, harder games, new items.
