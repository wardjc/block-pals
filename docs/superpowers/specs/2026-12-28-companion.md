# Choose your companion

Our player picks who walks with him: Pip as now, a puppy, a kitten, a bunny or a baby dinosaur.

- Ids: `pip | puppy | kitten | bunny | dino`. Default `pip`. Stored alone under `blockpals.companion.v1`
  (same shape as `heroSetting.ts`); missing, unknown or blocked storage reads as `pip`. The world save is not touched.
- The friend is still called Pip, with Pip's voice and lines, whichever body he picks. No existing line changes.
- Only the drawn model changes. `game/pal.ts` (following, leading, hopping) is untouched.
- Opened from the backpack: a second portrait button beside his own character's, showing the current companion.
  Never opens by itself, at start or otherwise.
- The picker is five big pictures, like the character picker (touch, keyboard and pad; same pausing and inert
  background). Generalise `HeroPicker` only as far as both need; the character picker must behave exactly as before.
- Tapping a picture chooses that companion, swaps the model at once and closes. Then Pip speaks one short true fact
  about the real animal (Pip as now: a friendly make-believe line) with its picture in the usual bubble. It obeys the
  break bubble and audio-lock rules and never talks over anyone.
- Facts: at most 12 words, true, British English, gentle. They go through the normal line files so the clip tests cover them.
- `render/companions.ts` exports `COMPANION_IDS`, `type CompanionId`, `makeCompanionModel(id): THREE.Group`.
  Every model has `userData.legs` like `makePalModel()`, so `animatePalTrot` works. `pip` returns `makePalModel()`.
- Play together: a visitor still sees Pip as now (the wire format does not change).
