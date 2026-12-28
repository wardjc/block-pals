/** One thing that is new in the game. Pip reads `line` aloud from a picture card. */
export interface NewsEntry {
  /** Never reused: it is how the game remembers what he has seen. */
  id: string;
  icon: string;
  title: string;
  line: string;
}

/** Newest first. Only the newest unseen one is ever shown; each line needs a voice clip (tools/voice). */
export const NEWS: readonly NewsEntry[] = [
  { id: 'professor-fossil', icon: '🦴', title: 'Professor Fossil', line: 'Play Professor Fossil’s puzzles in the sky and find bones for three dinosaur skeletons.' },
  { id: 'dino-town', icon: '🦕', title: 'Dinosaur town', line: 'Dinosaurs have a town in the sky, through the star arch.' },
];
