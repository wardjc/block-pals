/**
 * Professor Fossil's words: every story, question and sentence the dinosaur games can use. Short, decodable,
 * British English and kind. Imports with `.ts` so the voice exporter can run this file as it is.
 */
import type { WordOption, WordQuestion } from './wizardWords.ts';

const card = (image: string, text: string): WordOption => ({ text, picture: { image, label: text } });
const cards = (...pairs: Array<[string, string]>): WordOption[] => pairs.map(([image, text]) => card(image, text));
const words = (...texts: string[]): WordOption[] => texts.map(text => ({ text }));

/** Two or three short sentences, then a question. The first choice is the answer. */
function tale(sentences: string[], question: string, choices: WordOption[]): WordQuestion {
  return { display: [...sentences, question].join(' '), speech: [...sentences, question], choices };
}

const opposite = (word: string, ...choices: string[]): WordQuestion => {
  const ask = `What is the opposite of ${word}?`;
  return { display: ask, speech: [ask], choices: words(...choices) };
};

const rhyme = (word: string, ...choices: string[]): WordQuestion => {
  const ask = `Which word rhymes with ${word}?`;
  return { display: ask, speech: [ask], choices: words(...choices) };
};

const riddle = (first: string, second: string, choices: WordOption[]): WordQuestion =>
  ({ display: `${first} ${second} Who am I?`, speech: [first, second, 'Who am I?'], choices });

export const TRICKY_ASK = 'Which word goes with the picture?';
/** A longer word to read, often with a quiet letter. Every choice is a real word. */
const tricky = (image: string, ...choices: string[]): WordQuestion =>
  ({ display: TRICKY_ASK, speech: [TRICKY_ASK], picture: { image, label: choices[0]! }, choices: words(...choices) });

export const DINO_QUESTIONS = {
  tale: [
    tale(['Rex has a red ball.', 'He kicks it up.'], 'What colour is the ball?', cards(['🔴', 'red'], ['🔵', 'blue'], ['🟢', 'green'])),
    tale(['Dot is hot.', 'She swims in the pond.'], 'Where does Dot swim?', cards(['💧', 'pond'], ['🛏️', 'bed'], ['🌳', 'tree'])),
    tale(['A hen sits on a nest.', 'The nest has an egg.'], 'What is in the nest?', cards(['🥚', 'egg'], ['🎩', 'hat'], ['🧦', 'sock'])),
    tale(['Spike digs in the sand.', 'He finds a shell.'], 'What does Spike find?', cards(['🐚', 'shell'], ['🐟', 'fish'], ['☕', 'cup'])),
    tale(['It is wet.', 'Rex gets his big hat.', 'He puts it on.'], 'What does Rex put on?', cards(['🎩', 'hat'], ['🧦', 'sock'], ['💍', 'ring'])),
    tale(['Dot has a cake.', 'She cuts a bit.', 'She gives it to Rex.'], 'Who gets the bit of cake?', words('Rex', 'Dot', 'Spike')),
    tale(['Spike has a kite.', 'It gets stuck in a tree.', 'Rex gets it down.'], 'Where is the kite stuck?', cards(['🌳', 'in a tree'], ['💧', 'in a pond'], ['🎒', 'in a bag'])),
    tale(['Dot naps in the sun.', 'A bug lands on her nose.', 'She wakes up.'], 'Where does the bug land?', words('on her nose', 'on her foot', 'on her tail')),
    tale(['Rex has a cat and a dog.', 'The cat is black.', 'The dog is white.'], 'What colour is the dog?', cards(['⚪', 'white'], ['⚫', 'black'], ['🟤', 'brown'])),
    tale(['A frog sits on a log.', 'Then it jumps in the pond.'], 'Where is the frog now?', words('in the pond', 'on the log', 'in a nest')),
    tale(['Spike makes a den.', 'He uses long sticks.', 'Then he hides in it.'], 'What is the den made of?', words('sticks', 'bricks', 'snow')),
    tale(['Rex wants a snack.', 'He does not want a bun.', 'He picks a plum.'], 'What does Rex pick?', words('a plum', 'a bun', 'a nut')),
    tale(['Dot sees a star at night.', 'She makes a wish.', 'Then she goes to bed.'], 'When does Dot see the star?', words('at night', 'at lunch', 'at snack time')),
    tale(['Spike rides up the hill.', 'At the top he has a drink.'], 'Where does Spike have a drink?', words('at the top of the hill', 'in his bed', 'in a boat')),
    // Three sentences, then a "why" or "who" that the story answers.
    tale(['Rex lost his sock.', 'Dot looked under the bed.', 'She found it there.'], 'Who found the sock?', words('Dot', 'Rex', 'Spike')),
    tale(['Spike put on his boots.', 'It had rained all night.', 'The path was full of mud.'], 'Why did Spike put on boots?', words('the path was muddy', 'the sun was hot', 'his feet were sore')),
    tale(['Dot made a card.', 'Spike drew a star on it.', 'Then they gave it to Rex.'], 'Who drew the star?', words('Spike', 'Dot', 'Rex')),
    tale(['Rex did not eat lunch.', 'He played all morning.', 'Now his tummy rumbles.'], 'Why does his tummy rumble?', words('he is hungry', 'he is cold', 'he is sleepy')),
    tale(['The wind was strong.', 'It blew the hat off Dot.', 'Rex ran and got it back.'], 'Who got the hat back?', words('Rex', 'Dot', 'the wind')),
    tale(['Spike planted a seed.', 'He gave it water each day.', 'Soon a green shoot came up.'], 'Why did the seed grow?', words('it had water', 'it had a hat', 'it had a song')),
    tale(['Dot shut the window.', 'The night air was chilly.', 'Then she felt snug and warm.'], 'Why did Dot shut the window?', words('the air was chilly', 'the room was messy', 'she lost her shoe')),
    tale(['Rex and Spike had a race.', 'Spike stopped to tie his lace.', 'Rex got to the gate first.'], 'Who got to the gate first?', words('Rex', 'Spike', 'Dot')),
  ],
  // Easy first: everyday opposites and short rhymes, then rarer pairs and rhymes spelt in different ways.
  opposite: [
    opposite('big', 'small', 'red', 'soft'),
    rhyme('cat', 'hat', 'dog', 'sun'),
    opposite('hot', 'cold', 'big', 'wet'),
    opposite('up', 'down', 'in', 'on'),
    rhyme('dog', 'log', 'pig', 'cup'),
    opposite('day', 'night', 'sun', 'play'),
    rhyme('bee', 'tree', 'bug', 'hen'),
    opposite('wet', 'dry', 'cold', 'soft'),
    rhyme('sun', 'bun', 'sit', 'map'),
    opposite('happy', 'sad', 'funny', 'kind'),
    opposite('fast', 'slow', 'long', 'high'),
    rhyme('car', 'star', 'cap', 'bus'),
    opposite('open', 'shut', 'door', 'push'),
    opposite('full', 'empty', 'heavy', 'round'),
    rhyme('cake', 'snake', 'cat', 'milk'),
    rhyme('frog', 'fog', 'fish', 'fan'),
    opposite('early', 'late', 'soon', 'morning'),
    rhyme('night', 'kite', 'nest', 'note'),
    opposite('heavy', 'light', 'large', 'strong'),
    rhyme('chair', 'bear', 'chain', 'cheese'),
    opposite('above', 'below', 'over', 'beside'),
    rhyme('blue', 'shoe', 'blow', 'black'),
    opposite('before', 'after', 'until', 'again'),
    rhyme('snow', 'toe', 'cow', 'snap'),
    opposite('noisy', 'quiet', 'busy', 'happy'),
    rhyme('door', 'floor', 'deer', 'dock'),
    opposite('rough', 'smooth', 'bumpy', 'tough'),
    opposite('first', 'last', 'next', 'best'),
  ],
  riddle: [
    riddle('I say moo.', 'I give milk.', cards(['🐄', 'cow'], ['🐑', 'sheep'], ['🐖', 'pig'])),
    riddle('I say woof.', 'I wag my tail.', cards(['🐶', 'dog'], ['🐱', 'cat'], ['🐟', 'fish'])),
    riddle('I lay eggs.', 'I say cluck.', cards(['🐔', 'hen'], ['🐄', 'cow'], ['🐸', 'frog'])),
    riddle('I can buzz.', 'I make honey.', cards(['🐝', 'bee'], ['🐌', 'snail'], ['🦉', 'owl'])),
    riddle('I am green.', 'I hop and say ribbit.', cards(['🐸', 'frog'], ['🐇', 'rabbit'], ['🐝', 'bee'])),
    riddle('I swim all day.', 'I have fins.', cards(['🐟', 'fish'], ['🐔', 'hen'], ['🐶', 'dog'])),
    riddle('I say baa.', 'I have soft wool.', cards(['🐑', 'sheep'], ['🐴', 'horse'], ['🦆', 'duck'])),
    riddle('I say quack.', 'I swim on the pond.', cards(['🦆', 'duck'], ['🐑', 'sheep'], ['🐱', 'cat'])),
    riddle('I am very slow.', 'My home is on my back.', cards(['🐌', 'snail'], ['🐇', 'rabbit'], ['🐴', 'horse'])),
    riddle('I hoot at night.', 'I have big eyes.', cards(['🦉', 'owl'], ['🐖', 'pig'], ['🐌', 'snail'])),
    riddle('I have long ears.', 'I like carrots and I hop.', cards(['🐇', 'rabbit'], ['🐱', 'cat'], ['🐄', 'cow'])),
    riddle('I say neigh.', 'You can ride on me.', cards(['🐴', 'horse'], ['🐔', 'hen'], ['🐸', 'frog'])),
    riddle('I am very big and grey.', 'I have a long trunk.', cards(['🐘', 'elephant'], ['🐄', 'cow'], ['🦉', 'owl'])),
    riddle('I say meow.', 'I like to purr.', cards(['🐱', 'cat'], ['🐶', 'dog'], ['🦆', 'duck'])),
    // Harder: the clues need thinking about.
    riddle('I am a bird that cannot fly.', 'I swim where it is icy.', cards(['🐧', 'penguin'], ['🦆', 'duck'], ['🦉', 'owl'])),
    riddle('My neck is very long.', 'I eat leaves from tall trees.', cards(['🦒', 'giraffe'], ['🐴', 'horse'], ['🐘', 'elephant'])),
    riddle('I sleep upside down.', 'I fly when it is dark.', cards(['🦇', 'bat'], ['🦉', 'owl'], ['🐝', 'bee'])),
    riddle('I walk sideways on the sand.', 'I have two claws.', cards(['🦀', 'crab'], ['🐙', 'octopus'], ['🐌', 'snail'])),
    riddle('I have eight legs.', 'I spin a web.', cards(['🕷️', 'spider'], ['🐙', 'octopus'], ['🦀', 'crab'])),
    riddle('I have eight arms.', 'I live deep in the sea.', cards(['🐙', 'octopus'], ['🕷️', 'spider'], ['🐟', 'fish'])),
    riddle('I carry my baby in a pouch.', 'I jump on my strong back legs.', cards(['🦘', 'kangaroo'], ['🐇', 'rabbit'], ['🐸', 'frog'])),
    riddle('I start as a caterpillar.', 'Now I have bright wings.', cards(['🦋', 'butterfly'], ['🐝', 'bee'], ['🐞', 'ladybird'])),
  ],
  tricky: [
    tricky('🐑', 'lamb', 'lamp', 'land'),
    tricky('👍', 'thumb', 'thump', 'think'),
    tricky('👻', 'ghost', 'goat', 'gate'),
    tricky('🏰', 'castle', 'candle', 'camel'),
    tricky('🚀', 'rocket', 'pocket', 'racket'),
    tricky('🌈', 'rainbow', 'raincoat', 'window'),
    tricky('🏝️', 'island', 'iceberg', 'inside'),
    tricky('✍️', 'write', 'white', 'wait'),
    tricky('🐘', 'elephant', 'envelope', 'elbow'),
    tricky('☂️', 'umbrella', 'under', 'uncle'),
    tricky('🐙', 'octopus', 'October', 'orange'),
    tricky('🦋', 'butterfly', 'buttercup', 'button'),
    tricky('🎃', 'pumpkin', 'puppet', 'puddle'),
    tricky('🦕', 'dinosaur', 'dinner', 'doorstep'),
    // Longer words with quiet letters.
    tricky('🐋', 'whale', 'while', 'wheat'),
    tricky('👂', 'listen', 'lesson', 'lemon'),
    tricky('🌉', 'bridge', 'bright', 'brush'),
    tricky('🍪', 'biscuit', 'basket', 'bucket'),
    tricky('🎸', 'guitar', 'gutter', 'garden'),
    tricky('🍂', 'autumn', 'August', 'auntie'),
    tricky('✂️', 'scissors', 'sisters', 'sausages'),
    tricky('🎄', 'Christmas', 'crisps', 'crystal'),
  ],
} satisfies Record<string, WordQuestion[]>;

export interface Sentence { text: string; image: string }
const line = (image: string, text: string): Sentence => ({ image, text });

/** Sentences to put back in order, shortest first. The whole sentence is spoken, so the order is never a guess. */
export const ORDER_SENTENCES: readonly Sentence[] = [
  line('🐇', 'I can hop.'),
  line('☀️', 'It is hot.'),
  line('🥚', 'Rex has eggs.'),
  line('🐸', 'Frogs can jump.'),
  line('🐔', 'The hen is red.'),
  line('🛏️', 'Dot is in bed.'),
  line('🌳', 'I can see a tree.'),
  line('🎩', 'Rex has a big hat.'),
  line('🐚', 'Spike found a pink shell.'),
  line('🍰', 'Dot likes to eat jam cake.'),
  line('💧', 'The duck swims in the pond.'),
  line('⚽', 'Rex kicks the ball very high.'),
  line('🌧️', 'We splash in puddles after rain.'),
  line('⭐', 'At night we count the stars.'),
  line('🦕', 'The big dinosaur has a long neck.'),
  line('🍃', 'Dot picks green leaves for her lunch.'),
  line('⛰️', 'Spike can climb to the very top.'),
  line('🐢', 'The slow tortoise still got home first.'),
  line('🎁', 'Rex wrapped a present for his friend.'),
  line('🌋', 'We watched the volcano from far away.'),
];
export const ORDER_ASK = 'Put the words in order.';

/** A story sum's words. The number is spoken between each pair, e.g. "A nest has", 7, "eggs.". */
export interface StoryTheme {
  image: string;
  start: [string, string];
  gain: [string, string];
  lose: [string, string];
  ask: string;
}

export const STORY_THEMES: readonly StoryTheme[] = [
  { image: '🥚', start: ['A nest has', 'eggs.'], gain: ['Mum puts in', 'more.'], lose: ['Then', 'eggs hatch.'], ask: 'How many eggs are in the nest now?' },
  { image: '🍃', start: ['Dot has', 'leaves.'], gain: ['She picks', 'more.'], lose: ['She eats', 'of them.'], ask: 'How many leaves does Dot have now?' },
  { image: '🐚', start: ['Rex has', 'shells.'], gain: ['He finds', 'more.'], lose: ['He gives', 'to a pal.'], ask: 'How many shells does Rex have now?' },
  { image: '🪨', start: ['Spike has', 'stones.'], gain: ['He digs up', 'more.'], lose: ['He drops', 'of them.'], ask: 'How many stones does Spike have now?' },
];

export const SHARE_PARTS = { start: 'Share', middle: 'leaves between', end: 'dinos.', ask: 'How many does each dino get?' } as const;
export const BALANCE_PARTS = {
  ask: 'What makes both sides weigh the same?', left: 'The left side has', right: 'The right side has',
  and: 'and', blank: 'a missing weight.',
} as const;
export const CLOCK_ASK = 'What time is it?';
export const COIN_PARTS = { start: 'Which coins make', end: 'pence?' } as const;

/** The largest number any dinosaur question says. */
export const DINO_NUMBER_MAX = 50;

/** Every fixed phrase the dinosaur games speak (numbers are added by the exporter). */
export function dinoPhraseTexts(): string[] {
  return [...new Set([
    ...Object.values(DINO_QUESTIONS).flatMap(rows => rows.flatMap(row => row.speech)),
    ORDER_ASK, ...ORDER_SENTENCES.map(s => s.text),
    ...STORY_THEMES.flatMap(t => [...t.start, ...t.gain, ...t.lose, t.ask]),
    ...Object.values(SHARE_PARTS), ...Object.values(BALANCE_PARTS), CLOCK_ASK, ...Object.values(COIN_PARTS),
  ])];
}

export const FOSSIL_LINES = {
  hello: 'Hello! I’m Professor Fossil. Shall we play a game?',
  tryAgain: 'Have another go.',
  hint1: 'Look for the one that glows.',
  solved: 'Well worked out!',
  helped: 'We worked it out together!',
} as const;
