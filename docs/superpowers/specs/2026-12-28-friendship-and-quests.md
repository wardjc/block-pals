# Friendship and quests (village step 4)

Builds on section 7d of the 2026-11-05 design. Spoken, pictures and digits only, nothing ever lost, no failing.

**Hearts.** Each home villager (Bramble, Pebble, Fern, Willow) has 0 to 5 hearts. Hearts only ever rise.
- Sharing their favourite food: +1, at most once per villager per play day (local date). Any other edible food: thanks and
  a smile, nothing taken. Favourites: Bramble cake, Pebble carrot, Fern apple, Willow biscuit.
- Finishing one of their jobs: +1. The first trade ever with each shopkeeper: +1 (needs no new flag if one exists).
- Shown as pictures of hearts over the villager for a few seconds when they change, and on their card.

**Villager card.** Tapping a villager when close opens a small card (big buttons, at least 88 px): their portrait, five hearts,
and pictures for what can be done: job, share food (only if he holds their favourite), shop (Bramble and Pebble).
Speak-again and close buttons. Touch, keyboard and pad; pauses the game like other screens. From further off the tap walks him there.
Giving always needs the food button: a tap with food in hand never gives it by accident.

**Jobs.** One at a time overall, offered from the card and accepted with a tick. Each is one picture and a number up to 5.
- Bramble: bring 3 wheat; bring 2 eggs; bring 2 milk. Pebble: bring 5 stone; bring 3 sand; bring 1 gem stone's Gem is NOT asked for.
- Fern: plant 3 seeds; pick 3 carrots; feed 2 animals. Willow: bring 1 wool; find her lost cat; bring 1 apple.
- "Bring" jobs count what is in his bag now and take it only when he taps the tick at the villager. "Do" jobs count from acceptance.
- No timers. A job never expires or fails; he can put it down for another without penalty and nothing is taken.
- A small picture-and-count badge on screen shows the job; tapping it repeats it aloud. Pip offers no nagging: at most one
  reminder per play session.
- Reward: +1 heart and 3 coins (if coins would pass 99, as many as fit; the heart still comes). Then that villager rests
  about 3 minutes of play before offering another; they rotate, never the same twice running.
- The cat: a friendly cat sits at one of several safe, reachable spots within 24 blocks of Willow's house, purrs when he is near,
  and a tap sends it home. It is drawn, not a block, never blocks building, and is never stuck underground. If its spot
  becomes blocked it moves to another. Reuse the kitten companion model with a scarf-coloured collar.

**Five hearts.** That villager becomes a best friend: a one-time present (Bramble 2 cakes, Pebble 8 lamps, Fern 4 apple
saplings, Willow 8 white wool blocks), given in full or kept waiting until his bag has room, a new hello, and a heart by
their door. Best friends sometimes stroll as far as the player when he is in the village and wave. Visiting his cottage is not in this step.

**Save.** One optional field on the v3 save: `friendship?: { hearts, gifts, shared (last date), traded, turn, job? }` (`friends` already holds the grump friends). Rules:
additive only; validated on load (bad parts dropped, never the save); hearts and gifts merge by maximum/true so a stale
tab can never lower them; a present can never be given twice; absent field means zero hearts. The sky save path carries it
untouched. Older saves load unchanged. v1 and v2 keys are never written.

**Voices:** each villager speaks their own lines; existing line rules (12 words, British, no cheer words, true). Keep to about
70 new lines in all. **Play together:** a visitor cannot open cards or do jobs.
