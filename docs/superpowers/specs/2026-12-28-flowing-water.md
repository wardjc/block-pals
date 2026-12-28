# Flowing water and a bucket

Gentle, small and always undoable. No drowning, no flood, nothing washed away, nothing lost. Spoken and pictures only.

**The bucket.** Two items: Bucket and Full bucket (next free ids after Coin). Crafted once from 3 planks; it never wears out and
is never used up, sold, eaten, fed or placed as an item. Exactly one of the pair is in his bag at a time.
The once-only recipe counts either one as owned. If the bag cannot take the change, nothing happens.
- Tap any water with the empty bucket: it fills. Ponds, pools and caves' water are never lowered by this.
- Tap the ground or a block's side with the full bucket: it pours a spring in the cell a block would go in, under the ordinary
  placement rules, and the bucket is empty again.
- Tap a spring with the empty bucket: the spring goes and the bucket is full. A spring can also be dug like a block (gives nothing).
- From further off the tap walks him there first, as with blocks. The pad's Place button and the keyboard do the same.

**The spring.** One new block id from the spare ones (75). Not solid: he, animals and villagers walk through it, so water can never
trap or block anyone. It is an ordinary saved edit. Existing pond water (`BlockId.Water`) keeps its id and all its rules.

**The flow is worked out, never saved.** A pure module (`src/core/flow.ts`) takes the world and the springs and returns the wet cells
with a depth: straight down through air to the first floor, then outwards up to 4 cells on the level, down again at an edge.
- Only through air. It never enters a cell holding a plant, door, lamp, chest or anything else, and never changes a cell.
- Caps: 160 wet cells a spring, 24 springs; past that a spring is a still puddle. It stops at the world's edge.
- Same springs and world always give the same result, whatever order they were placed in. Block a stream and it finds its way
  round; take the block away and it comes back.
- Recomputed only when a block changes near a spring, never every frame, and at most one spring's worth of work per frame.
- Building or planting in a wet cell is allowed as if it were air.

**How it looks.** Clear blue, shallow (a quarter block on the level, a thin sheet when falling), moving gently. One extra draw call. White
drops where it lands. A soft trickle when he is within 6 blocks, quieter than speech, following the music/sfx rules. Never dark.

**Crops.** A plant within 2 cells of a spring or its stream grows half as fast again. It never dries out: no water means today's speed.

**Pip.** One line when he first makes the bucket, one when he first pours, one hint near a pond if he has an empty bucket (once ever, as
hint flags). News card for the update. Fact cards for the bucket and water. Existing line rules; at most 12 new lines.

**Save.** No new save fields or shape: two item ids, one block id and up to three hint flags. v1 and v2 keys are never written. The sky
islands work the same way (pouring over an island's edge falls to the cloud floor and stops). Older saves load unchanged.

**Play together.** A visitor may dig and place springs as they do blocks; each device works out the stream itself.

**Tests.** Pure flow tests (falls, spreads, blocked, reopened, caps, order, edge of the world, never touches a non-air cell, never
changes the world); bucket rules with random bags (never two, never none once made); save round trip with springs, at home and in
the sky; growth; a browser story: make, fill, pour, see the stream, build in it, scoop it up, reload. Frame cost with 24 springs.
