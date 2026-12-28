import { COMPANION_LINES } from './companions.ts';
import { DINO_NUMBER_MAX, FOSSIL_LINES, dinoPhraseTexts } from './dinoWords.ts';
import { factLines } from './facts.ts';
import { JOB_REMINDER_LINE, friendTexts } from './friendWords.ts';
import { LINES } from './lines.ts';
import { NEWS } from './news.ts';
import { shopTexts } from './shopWords.ts';
import { FERN_LINES, TOWNSFOLK, VILLAGERS, VILLAGER_LINES } from './villagers.ts';
import { WIZARD_LINES, numberQuestionPart, wizardPartTexts, wizardQuestionTexts } from './wizard.ts';

/**
 * Every line the game can speak, per speaker (pip, bramble, pebble, fern, granny, wizard, fossil), de-duplicated.
 * The voice exporter and the clip tests both read this, so a new line cannot be forgotten.
 */
export function spokenLines(): Record<string, string[]> {
  const out: Record<string, string[]> = { pip: [...new Set([...Object.values(LINES).flat(), ...factLines(), ...NEWS.map(n => n.line), ...Object.values(COMPANION_LINES).map(c => c.line), JOB_REMINDER_LINE])] };
  for (const v of [...VILLAGERS, ...TOWNSFOLK]) {
    const own = [...(out[v.speaker] ?? []), ...VILLAGER_LINES[v.id]];
    if (v.id === 'fern') own.push(...FERN_LINES.seedGift, ...FERN_LINES.moreSeeds);
    if (v.id === 'bramble' || v.id === 'pebble') own.push(...shopTexts(v.id));
    if (v.id === 'bramble' || v.id === 'pebble' || v.id === 'fern' || v.id === 'willow') own.push(...friendTexts(v.id));
    out[v.speaker] = [...new Set(own)];
  }
  // Orlo the wizard: his lines and the fragments his counting sentences are stitched from.
  out.wizard = [...new Set([...Object.values(WIZARD_LINES).flat(), ...wizardPartTexts(), ...wizardQuestionTexts()])];
  // Professor Fossil: his question phrases and the numbers they are stitched with.
  const numbers = Array.from({ length: DINO_NUMBER_MAX + 1 }, (_, n) => numberQuestionPart(n));
  out.fossil = [...new Set([...dinoPhraseTexts(), ...numbers, ...Object.values(FOSSIL_LINES)])];
  return out;
}
