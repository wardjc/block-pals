import type { HomeVillagerId } from './villagers.ts';

/** What the villagers say on their cards. British English, at most 12 words, no cheers, true when said. */
export interface FriendLines {
  /** The card opens. */
  card: string;
  accepted: string;
  notYet: string;
  done: string;
  /** Their favourite food, shared. */
  favourite: string;
  /** Any other food: thanks, nothing taken. */
  thanks: string;
  /** Resting after a job. */
  resting: string;
  /** The new hello of a best friend. */
  best: [string, string];
  present: string;
  /** The present is waiting for room in his bag. */
  waiting: string;
}

export const FRIEND_LINES: Record<HomeVillagerId, FriendLines> = {
  bramble: {
    card: 'What shall we do today, neighbour?',
    accepted: 'Thank you, neighbour. There is no hurry.',
    notYet: 'Not quite yet, neighbour. Take your time.',
    done: 'Just what I needed. Here are three coins.',
    favourite: 'Cake is my favourite. Thank you, friend.',
    thanks: 'That is kind. You keep it, neighbour.',
    resting: 'I am having a little rest, neighbour.',
    best: ['Here is my best friend! Hello!', 'Hello, best friend. My hat wobbles for you.'],
    present: 'Two cakes for you, my best friend.',
    waiting: 'I have a present. Your bag needs more room.',
  },
  pebble: {
    card: 'What shall we do today, friend?',
    accepted: 'Thank you, friend. There is no hurry.',
    notYet: 'Not quite yet, friend. Take your time.',
    done: 'Splendid work, friend. Here are three coins.',
    favourite: 'A carrot, my favourite! Thank you, friend.',
    thanks: 'Kind of you, friend. You keep it.',
    resting: 'I am resting my moustache, friend.',
    best: ['Ahoy, my best friend! Good to see you.', 'Hello, best friend. My moustache is smiling.'],
    present: 'Eight lamps for you, my best friend.',
    waiting: 'I have a present. Make room in your bag.',
  },
  fern: {
    card: 'What shall we do today?',
    accepted: 'Thank you. There is no hurry at all.',
    notYet: 'Not quite yet. Take your time.',
    done: "You've done it! Here are three coins.",
    favourite: 'An apple, my favourite! Thank you.',
    thanks: "That's kind of you. You keep it.",
    resting: "I'm having a little sit down.",
    best: ['My best friend! Hello!', "Hello, best friend. I'm happy you're here."],
    present: 'Four apple saplings for my best friend.',
    waiting: 'I have a present. Your bag needs more room.',
  },
  willow: {
    card: 'What shall we do today, dear?',
    accepted: 'Thank you, dear. There is no hurry.',
    notYet: 'Not quite yet, dear. Take your time.',
    done: 'How lovely, dear. Here are three coins.',
    favourite: 'A biscuit, my favourite. Thank you, dear.',
    thanks: 'How kind, dear. You keep it.',
    resting: 'I am having a little snooze, dear.',
    best: ['Hello, my best friend. Come and sit.', 'My dear best friend, it is good to see you.'],
    present: 'Eight white wool blocks, for my best friend.',
    waiting: 'I have a present, dear. Make a little room.',
  },
};

/** What each villager says when offering their jobs, in the order of JOBS (jobs.ts). */
export const JOB_LINES: Record<HomeVillagerId, string[]> = {
  bramble: [
    'Could you bring me three wheat, please?',
    'Could you bring me two eggs, please?',
    'Could you bring me two milks, please?',
  ],
  pebble: [
    'Could you bring five stone blocks, friend?',
    'Could you bring three sand blocks, friend?',
  ],
  fern: [
    'Could you plant three seeds for me?',
    'Could you pick three carrots for me?',
    'Could you feed two animals for me?',
  ],
  willow: [
    'Could you bring me one wool, dear?',
    'My cat has wandered off. Can you find her?',
    'Could you bring me one apple, dear?',
  ],
};

/** Willow, when her cat has been sent home. */
export const CAT_HOME_LINE = 'My cat is home. Thank you, dear.';
/** Pip, once a session, when a job has been waiting a while. */
export const JOB_REMINDER_LINE = 'Your job picture can tell you what to do.';

/** Every friendship line one villager can speak. */
export function friendTexts(who: HomeVillagerId): string[] {
  const { best, ...lines } = FRIEND_LINES[who];
  return [...Object.values(lines), ...best, ...JOB_LINES[who], ...(who === 'willow' ? [CAT_HOME_LINE] : [])];
}
