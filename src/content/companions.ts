import type { CompanionId } from '../render/companions.ts';

/** What Pip says when he picks who walks with him: one short true fact, and the picture for the bubble. */
export const COMPANION_LINES: Record<CompanionId, { line: string; picture: string }> = {
  pip: { line: "I'm a make-believe fox, and I love exploring with you!", picture: '🦊' },
  puppy: { line: 'A puppy can smell things much better than we can.', picture: '🐶' },
  kitten: { line: "A kitten's whiskers help it feel what is close by.", picture: '🐱' },
  bunny: { line: 'A bunny can turn its ears to hear all around.', picture: '🐰' },
  dino: { line: 'Baby dinosaurs hatched out of eggs, just like baby birds.', picture: '🦕' },
};
