# Shops and coins (village step 3)

Builds on section 7d of the 2026-11-05 design. Gentle, spoken, no reading needed, nothing ever lost.

**Coins and food are ordinary bag items**: `Coin = 124`; `Bread = 111`, `Cake = 112`, `Biscuit = 113` (edible).
No new save fields. Coins only leave the bag when he buys something. They are not placed, eaten, fed or planted.

**Two shops at home**, opened by tapping the shopkeeper when close (a tap from further off walks him there):
- **Bramble (bakery).** Sells bread 2, biscuit 3, cake 6. Buys wheat 1, egg 2, milk 2, apple 1, carrot 1, potato 1.
- **Captain Pebble (block shop).** Sells sets of 4: lantern or glowing block if the game has one, glass, brick, and
  each coloured wool; prices 2 to 8. Buys spare plain blocks in tens for 1 coin: dirt, sand, stone, wood, planks.
- Never buys gems, seeds, saplings, weapons, wool, magic, star or dinosaur blocks, or diamonds.
- Prices live in one table: whole numbers 1 to 20. A test proves that no chain of buying, crafting and selling makes
  coins from nothing, using the real recipe list.

**Never stuck:** with fewer than 2 coins and nothing to sell to either shop, his next visit to Bramble gives 3 coins,
at most once in ten minutes of play. The clock is not saved.

**The screen** follows the wizard's trade screen: big picture cards, the price as a digit with that many dots, his
coins at the top with dots up to 20, a buy side and a sell side shown by pictures (not words), and a speak-again button.
- One tap picks a card and says it ("Cake costs six coins"); a big tick confirms. No accidental purchases.
- Trades are all or nothing, as in `wizardTrade.ts`: if coins or goods would pass 99, or he has too few coins,
  nothing changes, and the shopkeeper says so kindly and shows how many more he needs.
- Selling never offers something he has fewer of than the price asks. He is never told off.
- Touch, keyboard and pad. Pauses the game like the other screens. Save at once after each trade.

**Voices:** Bramble and Pebble speak their own lines: at most 12 words, British English, no cheer words, following the
existing line rules. Facts cards for the four new items. Their hellos still work as before.
**Pictures:** new icons drawn in the style of the current ones (plain code or SVG as the others are).
**Hints:** the first time a shopkeeper greets him after this update they mention the shop once (existing hint flags,
which only ever get added to).
**Play together:** a visitor cannot open the shops, as with Orlo.
**Not now:** the sky town's shops, furniture, hearts and quests.
