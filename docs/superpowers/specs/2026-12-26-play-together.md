# Play together: a grown-up visits our player's world

A second person on their own device, on the same home Wi-Fi, walks, digs and builds in our player's world.

## Approaches
1. **QR codes both ways (chosen by the parent).** No outside service at all. Costs two scans each time.
2. PeerJS matchmaking: easier to join, but relies on an outside service. Turned down.
3. Split screen on one device: small views, and everything is drawn twice on a slow tablet.

## Decisions
- **Host and visitor.** The host (his device) runs the world and is the only one that saves it. One visitor at a time.
- **No outside service.** A plain WebRTC data channel with `iceServers: []`: no broker, STUN or TURN. The two codes are the
  whole introduction. Game data never leaves the home network.
- **Joining.** The host shows code 1 (the offer). The visitor scans it and shows code 2 (the answer). The host scans that,
  and they are connected. Both devices need a camera. Scanning code 2 is the host's permission, so there is no extra
  "let them in" step. Codes are single use and stop working when the door is closed or after 5 minutes.
- **The codes** carry only what the connection needs in a compact, versioned binary form (not the raw SDP), small enough
  to scan easily between two screens. Never a name, a save or world data. Host addresses may be plain or `.local`.
- **The camera** is asked for only when a scan screen opens, is switched off as soon as it closes or a code is read, and
  pictures never leave the device or get stored. A button swaps front and back cameras. `BarcodeDetector` is used when
  the device has it, otherwise jsQR. QR code is bundled, loaded only when needed, and works offline.
- **If it cannot connect** within 20 seconds (some Wi-Fi keeps devices apart), both sides say so kindly in Grown-ups wording. The
  20 seconds start when the host has scanned code 2; until then the visitor waits up to 5 minutes for the scan.
- **No chat, voice, names or free text.** Only a character and actions.
- **The visitor's own game is untouchable.** A visit is a separate mode in which every storage access goes to an
  in-memory store seeded with only the character, controller mapping and sound settings. No `blockpals.*` world, bag,
  sky or land key on the visitor's device is written while visiting. A live connection cannot survive a page reload, so
  the visitor connects first and then opens the visited world in the same page, before any world of its own is loaded.
  Leaving reloads normally.
- **Loading the world.** The host sends protocol version, build version, land, seed, generator version and edits. The
  visitor generates the same land, applies the edits, and compares a checksum of all cells. A mismatch is a kind
  "try again", never a half-right world. Different builds: both are asked to update.
- **The host decides.** The visitor asks to dig, place, plant, help or open; the host checks it with the normal game rules
  at the visitor's position (reach, unbreakable blocks, nobody standing there, item held) and answers. Both see the result.
  The visitor's screen may show it early and puts it back if refused. All input from the wire is validated and rate
  limited; malformed messages are dropped and never throw. The host's tablet must stay smooth.
- **The visitor's bag.** Starts empty and is kept by the host. What the visitor digs goes in it; when the visitor leaves
  or drops out, everything goes into our player's bag, so nothing is lost. It is written down together with each save of
  the world, so a crash takes both back to the same moment. It is stored under its own key
  `blockpals.visitor.v1` until merged, exactly once, even across a crash. What does not fit stays there for next time.
- **Chests, wizard, Stars, crafting, eating and rewards** belong to our player only. A visitor's tap on them does nothing.
- **Creatures.** The host moves the animals, dinosaurs, grumps, friends and Pip and sends positions about 8 times a second;
  the visitor only draws them. The visitor may pet animals and dinosaurs.
- **Being apart.** Menus on either device never pause the other player (creatures stand still while our player has one open). If the host's page is hidden, the visitor sees a
  resting picture until it returns. A short Wi-Fi drop is given 30 seconds to recover by itself; after that the visit ends
  and joining again needs two new scans. Our player just carries on.
- **Travelling through the arch** reloads the host's page, so it ends the visit. The visitor gets a kind screen that leads
  straight to the scanner, and the visit can start again in the other land. The visitor cannot use the arch.
- **Finding it.** Grown-ups menu: "Play together", with "Open my door" and "Visit". Not on the child's play screen. A small
  picture of the visitor shows during a visit; tapping it offers to end it.
- **Saves.** No change to `blockpals.save.v3` or `blockpals.sky.v1`. v1 and v2 are never written.

## Chunks
A. Protocol, validation, QR codes, WebRTC transport, host and visitor sessions, visitor bag. Pure and tested, not wired.
B. Visit boot, both characters drawn, walking, digging and building, camera and door screens, two-page browser tests.
C. Creatures, hidden pages, dropped connections, the arch, performance.
