import { STAR_BLOCKS } from './mythical';

/** The part of the wizard's state the arch reads: how many of each Star block he has won, ever. */
export interface StarWins { starBlocks?: Partial<Record<number, number>> }

/** Which of the eight stars on the arch are lit, in STAR_BLOCKS order: won, not held, so using a block never dims one. */
export const starsWon = (w: StarWins): boolean[] => STAR_BLOCKS.map(id => (w.starBlocks?.[id] ?? 0) >= 1);

/** The arch opens when every kind of Star block has been won. */
export const skyOpen = (w: StarWins): boolean => starsWon(w).every(Boolean);
