# The dinosaur wizard (sky islands, stage 3)

Professor Fossil, a small purple long-neck dinosaur with a starry hat and round glasses, sets puzzles that take some
working out. Follows specs/2026-12-22-sky-islands.md. For a player of 5 who adds to 20, reads short sentences and enjoys Orlo's Star games.
Gentle, bright, British English, never a failure, nothing ever lost.

## Decisions
- **A third puzzle track, `dino`,** beside `everyday` and `star`, with its own level (0..9) from its own clean solves. Easy at
  level 0, one idea harder at a time. Hints, replay and "he always gets the prize" work exactly as in Orlo's games. One right answer each.
  - Maths: `story` (one-step then two-step story sums, within 20 then 50), `share` (equal sharing, always exact), `balance`
    (what makes both sides weigh the same), `clock` (o'clock, half past, then quarter past and quarter to), `coins` (UK coins making an amount).
  - Reading: `tale` (two or three short sentences, then a question), `order` (put the words of a sentence in order),
    `opposite` (opposites and rhymes), `riddle` (who am I?), `tricky` (longer words, some with a silent letter).
  - The whole question is spoken. Pictures and digits carry the meaning where they can.
- **Prizes, every solve:** one fossil bone, and 2 of a dinosaur block he holds fewest of (skipping full stacks).
  - Blocks, ids 80..83: Amber, FossilStone, SpeckledShell, FernBlock. Ids 75..79 stay spare. Existing ids never change.
  - Bones are not bag items: a count that only rises, 18 in all (three skeletons of six, in order: three-horn, plate-back, long-neck).
    Past 18 he still gets the blocks.
- **Saving:** additive optional fields on the v3 wizard object, cleaned field by field and merged by maximum, like `star`:
  `dino?: { solved, clean }`, `bones?: number`, `dinoBlocks?: Record<id, n>`. v1 and v2 saves are never written.
- **His home:** a cosy cave-style house on its own small new island, joined to the dinosaur town by one wide cloud bridge, with three
  skeleton stands outside. SKY_GEN 3: every cell outside the new island, its bridge and their join is identical to SKY_GEN 2, and the player's edits win.
  The skeletons are drawn, not blocks; each shows only the bones won.

## Chunks (one after another)
A. Track, content, prizes, save fields, tests. B. Art: wizard, bones, four tiles. C. Island and home. D. Screen, wiring, voices, browser tests. Then one independent review.
