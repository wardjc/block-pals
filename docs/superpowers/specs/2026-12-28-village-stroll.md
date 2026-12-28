# Villagers stroll near their houses

- At home, each villager now and then walks out of the door, potters within about 8 blocks of the house, and
  comes back to the usual spot. Long rests; at most two out at once. Dinosaur townsfolk stay put for now.
- Pure logic in its own module with an injected random source, reusing `pathfind.ts` and `wander.ts`. Bounded work:
  no path search in more than one frame in ten, and none while paused.
- They only walk where he could walk: never through blocks, into water, off a drop of more than one, or onto crops.
  If the way is blocked, by his building or otherwise, they turn back or stay. If a cell they stand in is filled, they
  return to the nearest free cell near home. They never dig, place, push or block him (not solid, as now).
- He can always find them: a villager whose greeting, gift or food is waiting stays home, and one he comes within
  6 blocks of stops and faces him. Every existing greeting, gift, top-up and trade still works exactly as before,
  wherever the villager stands. Nobody goes out during a break bubble, puzzle, or Pip's lead to the village.
- Positions are not saved: everyone starts at home each time. The save format does not change.
- Legs move only as far as they really walk, using the shared walk cycle if the model allows it.
- Play together: a visitor sees what they see now; the wire format does not change.
