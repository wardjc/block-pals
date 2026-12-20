export interface Picture {
  image: string;
  label: string;
}

export interface WordOption {
  text?: string;
  picture?: Picture;
}

export interface WordQuestion {
  display: string;
  speech: string[];
  picture?: Picture;
  /** First choice is the answer. Choices are shuffled before play. */
  choices: WordOption[];
}

const picture = (image: string, label: string): Picture => ({ image, label });
const word = (text: string): WordOption => ({ text });
const pictured = (image: string, text: string): WordOption => ({ text, picture: picture(image, text) });

const ship = pictured('🚢', 'ship');
const fish = pictured('🐟', 'fish');
const shell = pictured('🐚', 'shell');
const chick = pictured('🐥', 'chick');
const chair = pictured('🪑', 'chair');
const cheese = pictured('🧀', 'cheese');
const bath = pictured('🛁', 'bath');
const teeth = pictured('🦷🦷', 'teeth');
const thumb = pictured('👍', 'thumb');
const feather = pictured('🪶', 'feather');

// Each clue names a sound in a real word. Keep voiceless /θ/ (thumb, bath, teeth)
// and voiced /ð/ (feather) in different questions.
const phonics = (display: string, clue: string, choices: WordOption[]): WordQuestion =>
  ({ display, speech: [clue], choices });

const common = (text: string, sentence: string, ...distractors: string[]): WordQuestion =>
  ({ display: sentence, speech: [sentence, 'Find the word', text], choices: [text, ...distractors].map(word) });

const scene = (image: string, label: string): WordOption => ({ picture: picture(image, label) });
const catOnMat = scene('🐈\n🟪', 'a cat on a mat');
const dogOnMat = scene('🐕\n🟪', 'a dog on a mat');
const catWithBall = scene('🐈⚽', 'a cat with a ball');
const duckInPond = scene('🦆\n💧', 'a duck in water');
const rabbitWithCarrot = scene('🐇🥕', 'a rabbit with a carrot');
const dogWithBall = scene('🐕⚽', 'a dog with a ball');

const match = (sentence: string, choices: WordOption[]): WordQuestion =>
  ({ display: sentence, speech: ['Find the picture', sentence], choices });

const vowel = (text: string, letters: string, image: string, ...distractors: string[]): WordQuestion =>
  ({ display: text.replace(letters, '___'), picture: picture(image, text), speech: ['Fill the gap in', text],
    choices: [letters, ...distractors].map(word) });

const finish = (before: string, after: string, choices: string[], clue?: Picture): WordQuestion =>
  ({ display: `${before} ___${after}`, picture: clue,
    speech: ['Finish the sentence', before, 'blank', after].filter(part => part && part !== '.'),
    choices: choices.map(word) });

export const WORD_QUESTIONS = {
  phonics: [
    phonics('Starts with sh', 'Which picture starts like shop?', [ship, chick, thumb]),
    phonics('Starts with ch', 'Which picture starts like chat?', [chick, shell, thumb]),
    phonics('Starts with th', 'Which picture starts like thick?', [thumb, ship, chair]),
    phonics('Ends with sh', 'Which picture ends like dish?', [fish, bath, cheese]),
    phonics('Starts with ch', 'Which picture starts like chop?', [cheese, shell, thumb]),
    phonics('Ends with th', 'Which picture ends like moth?', [bath, fish, chick]),
    phonics('Starts with sh', 'Which picture starts like shed?', [shell, thumb, chair]),
    phonics('Starts with ch', 'Which picture starts like chin?', [chair, ship, thumb]),
    phonics('Ends with th', 'Which picture ends like moth?', [teeth, fish, chick]),
    phonics('Middle sound th', 'Which picture has the middle sound in weather?', [feather, fish, cheese]),
  ],
  common: [
    common('the', 'I see the cat.', 'to', 'we'),
    common('you', 'Can you see me?', 'your', 'she'),
    common('we', 'Here we go.', 'he', 'me'),
    common('my', 'This is my bag.', 'me', 'by'),
    common('he', 'Here he is.', 'we', 'she'),
    common('she', 'Can she hop?', 'he', 'see'),
    common('said', 'Pip said hello.', 'sad', 'say'),
    common('come', 'Come and see.', 'some', 'can'),
    common('one', 'I have one hat.', 'on', 'no'),
    common('there', 'Sit over there.', 'here', 'they'),
    common('some', 'I can see some ducks.', 'come', 'same'),
  ],
  picture: [
    match('The cat is on the mat.', [catOnMat, dogOnMat, catWithBall]),
    match('The dog is on the mat.', [dogOnMat, catOnMat, dogWithBall]),
    match('The duck is in the pond.', [duckInPond, rabbitWithCarrot, dogWithBall]),
    match('The rabbit has a carrot.', [rabbitWithCarrot, dogWithBall, duckInPond]),
    match('The dog has a ball.', [dogWithBall, dogOnMat, rabbitWithCarrot]),
  ],
  vowel: [
    vowel('boat', 'oa', '⛵', 'ee', 'oi'),
    vowel('sheep', 'ee', '🐑', 'oa', 'ai'),
    vowel('rain', 'ai', '🌧️', 'ee', 'oi'),
    vowel('goat', 'oa', '🐐', 'ee', 'oo'),
    vowel('train', 'ai', '🚆', 'ee', 'oi'),
    vowel('feet', 'ee', '🦶🦶', 'oa', 'oi'),
    vowel('moon', 'oo', '🌕', 'ee', 'oi'),
    vowel('coin', 'oi', '🪙', 'ee', 'oa'),
    vowel('book', 'oo', '📕', 'ee', 'oa'),
  ],
  sentence: [
    finish('A duck can', '.', ['swim', 'read', 'clap']),
    finish('I wear my hat on my', '.', ['head', 'hand', 'foot'], picture('🤠', 'a face with a hat')),
    finish('A rabbit has long', '.', ['ears', 'wings', 'fins']),
    finish('On my feet I wear', '.', ['socks', 'hats', 'belts']),
    finish('A bird has', ' to help it fly.', ['wings', 'paws', 'teeth']),
    finish('A fish can swim in the', '.', ['pond', 'tree', 'sky']),
    finish('I use a', ' to eat my soup.', ['spoon', 'comb', 'sock']),
    finish('A bee makes', '.', ['honey', 'jam', 'toast']),
  ],
} satisfies Record<string, WordQuestion[]>;

export const SPELL_WORDS = [
  picture('🐱', 'cat'), picture('🐶', 'dog'), picture('☀️', 'sun'),
  picture('🐟', 'fish'), picture('🚢', 'ship'), picture('🦆', 'duck'),
  picture('🐸', 'frog'), picture('🐌', 'snail'), picture('🚆', 'train'),
  picture('🐑', 'sheep'), picture('🍞', 'toast'), picture('🎨', 'paint'),
];
