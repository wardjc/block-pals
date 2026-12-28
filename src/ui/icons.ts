import { ItemId, ITEMS } from '../core/items';

// A shared ink outline and rounded joins keep the silhouettes clear at bag size.
// Decorative inline SVGs. The containing button or label supplies the name.
const ink = '#42374a';
const gold = '#ffcc59';
const mint = '#7bce83';
const cream = '#fff4d8';
const coral = '#ff7968';
const aqua = '#67d6db';

const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true"
    stroke="${ink}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const path = (fill: string, d: string) => `<path fill="${fill}" d="${d}"/>`;
const line = (d: string, color = ink, width = 3) =>
  `<path fill="none" stroke="${color}" stroke-width="${width}" d="${d}"/>`;
const dot = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="none"/>`;
const shine = (x: number, y: number) =>
  `<path transform="translate(${x} ${y})" fill="white" stroke="none" d="M0 -6Q1 -1 5 0Q1 1 0 6Q-1 1 -5 0Q-1 -1 0 -6"/>`;

export const controlIcons = {
  // Chunky pictures for the "find out" card: a magnifying glass, a speaker and two arrows.
  magnifier: svg(
    line('M42 42L58 58', '#8a5a34', 9) + line('M42 42L58 58', '#c58b56', 4) +
    path('#dff6ff', 'M27 6C41 6 51 16 51 28C51 40 41 50 27 50C13 50 3 40 3 28C3 16 13 6 27 6Z') +
    line('M13 22Q16 14 25 13', 'white', 5) + shine(37, 36),
  ),
  speaker: svg(
    path(gold, 'M6 24H18L32 12V52L18 40H6Z') +
    line('M42 22Q49 32 42 42', ink, 4) + line('M49 14Q62 32 49 50', ink, 4),
  ),
  arrowLeft: svg(path(mint, 'M6 32L28 8V22H58V42H28V56Z') + line('M30 28H50', 'white', 3)),
  arrowRight: svg(path(mint, 'M58 32L36 8V22H6V42H36V56Z') + line('M14 28H34', 'white', 3)),
  catFace: svg(
    path('#a6afbf', 'M12 30L10 6L25 16H39L54 6L52 30Q58 56 32 56Q6 56 12 30Z') +
    dot(23, 32, 4, ink) + dot(41, 32, 4, ink) + path(coral, 'M28 40H36L32 45Z') +
    line('M32 45Q27 51 23 47M32 45Q37 51 41 47') + path('#e5484d', 'M17 54Q32 62 47 54L45 60Q32 66 19 60Z'),
  ),
  cow: svg(
    path(cream, 'M16 18Q4 8 4 18Q6 28 16 28Z') + path(cream, 'M48 18Q60 8 60 18Q58 28 48 28Z') +
    path('#fffaf1', 'M16 14Q32 6 48 14Q52 34 46 46H18Q12 34 16 14Z') + dot(24, 26, 4, ink) + dot(40, 26, 4, ink) +
    path('#ffb3bd', 'M16 46Q16 36 32 36Q48 36 48 46Q48 58 32 58Q16 58 16 46Z') + dot(25, 47, 3, ink) + dot(39, 47, 3, ink),
  ),
  again: svg(
    line('M50 24Q42 8 26 12Q10 18 12 34Q16 52 34 52Q46 52 52 40', ink, 9) +
    line('M50 24Q42 8 26 12Q10 18 12 34Q16 52 34 52Q46 52 52 40', aqua, 4) + path(aqua, 'M57 10L55 32L36 26Z'),
  ),
  hand: svg(
    path('#ffc58a', 'M20 54C15 48 10 41 6 34C2 26 10 23 15 28L19 32L15 15C13 8 22 6 24 13L27 24L26 9C26 2 36 2 36 9L37 23L39 13C40 6 49 8 48 15L46 27L49 21C52 15 60 19 57 26L53 43Q52 51 45 55Z') +
    line('M20 33Q29 30 32 40', '#d88958') +
    path(aqua, 'M19 50H47Q51 50 51 54V59H16V54Q16 50 19 50Z') + dot(44, 55, 2, cream),
  ),
  backpack: svg(
    path(gold, 'M22 16V11C22 1 42 1 42 11V16H35V12Q32 8 29 12V16Z') +
    path('#c85451', 'M13 31Q5 30 5 38V49Q5 55 15 54H49Q59 55 59 49V38Q59 30 51 31Z') +
    path(coral, 'M11 31Q11 12 29 12H35Q53 12 53 31V51Q53 59 45 59H19Q11 59 11 51Z') +
    line('M17 29Q17 19 26 18', '#ffbc91', 4) +
    path(gold, 'M18 44Q18 36 25 36H39Q46 36 46 44V52H18Z') +
    line('M19 43H45M38 44V47') + path(cream, 'M32 19L38 25L32 31L26 25Z'),
  ),
  hammer: svg(`<g transform="translate(3 6) scale(.9) rotate(39 32 32)">` +
    path('#e59956', 'M26 20H38L40 55Q40 61 32 61Q24 61 24 55Z') +
    line('M30 31V51', gold) +
    path('#97b6ce', 'M10 8H21V11H26V7H40Q52 7 58 23Q46 17 40 25H26V22H21V26H10Z') +
    line('M21 11V22M31 12H40', ink) + line('M14 13V20', 'white') + '</g>'),
};

const apple =
  path(coral, 'M32 21C12 10 3 31 13 49Q20 62 32 56Q45 62 52 47C61 29 50 11 32 21Z') +
  line('M32 24Q32 13 26 8', ink, 4) +
  path(mint, 'M32 17Q32 3 49 5Q48 18 32 17Z') +
  line('M17 34Q17 28 22 27', cream, 5);

const carrot =
  path(mint, 'M33 24C24 7 35 4 39 16C43 -2 56 4 48 17C63 10 64 25 43 27Z') +
  path('#ff993e', 'M7 54Q14 30 28 20C39 12 54 28 44 39Q33 51 11 58Q5 60 7 54Z') +
  line('M22 26L28 32M35 46L31 42M13 43L17 47') + line('M32 23L36 24', cream);

const potato =
  path('#e8ab65', 'M8 34C9 16 21 6 35 10Q45 12 47 23C49 30 58 31 57 43C56 58 38 59 23 55Q4 51 8 34Z') +
  line('M16 29Q19 18 29 17', '#ffe09b', 5) +
  line('M22 42L24 43M38 26L37 28M42 46L45 45', '#a46042', 4);

const wheat =
  `<g transform="rotate(26 32 32)">` + line('M32 15V63', ink, 5) +
  path(gold, 'M32 22Q19 14 32 2Q45 14 32 22Z') +
  [14, 27, 40].map(y => `<g transform="translate(0 ${y})">` +
    path(gold, 'M32 15Q16 15 16 0Q32 0 32 15Q48 15 48 0Q32 0 32 15Z') +
    line('M21 5L24 8', cream) + '</g>').join('') + '</g>';

function seedPacket(crop: string): string {
  return svg(
    path(cream, 'M10 7H54V57L48 54L43 57L37 54L32 57L26 54L21 57L16 54L10 57Z') +
    path(mint, 'M9 6H55V16H9Z') + line('M16 11H24', cream) +
    `<g transform="translate(13 16) scale(.6)" stroke-width="4.5">${crop}</g>`,
  );
}

const bubble = (x: number, y: number, r: number) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="#a8edfa"/>` +
  dot(x - r * .32, y - r * .32, r * .29, 'white');

export const itemIcons: Record<ItemId, string> = {
  [ItemId.WheatSeed]: seedPacket(wheat),
  [ItemId.CarrotSeed]: seedPacket(carrot),
  [ItemId.PotatoSeed]: seedPacket(potato),
  [ItemId.AppleSapling]: svg(
    path('#c58b56', 'M27 32H37L38 52L47 58H16L26 52Z') +
    path(mint, 'M17 21C16 1 45 -1 47 19C67 23 56 50 37 40Q31 46 24 41C3 49 -1 23 17 21Z') +
    line('M23 17Q24 11 31 11', '#c7f29a', 4) +
    `<g transform="translate(29 15) scale(.45)" stroke-width="6">${apple}</g>`,
  ),
  [ItemId.Apple]: svg(apple),
  [ItemId.Carrot]: svg(carrot),
  [ItemId.Potato]: svg(potato),
  [ItemId.Wheat]: svg(wheat),
  [ItemId.Egg]: svg(
    path(cream, 'M11 38C11 23 23 5 32 5S53 23 53 38C53 66 11 66 11 38Z') +
    line('M19 31Q21 22 27 17', 'white', 5) + line('M28 51Q42 54 46 41', '#efcc99', 5),
  ),
  [ItemId.Milk]: svg(
    path('#a5ddf0', 'M23 12H41V21Q50 29 50 36V52Q50 59 43 59H21Q14 59 14 52V36Q14 29 23 21Z') +
    path('#fffdf2', 'M14 36Q23 31 32 35T50 35V52Q50 59 43 59H21Q14 59 14 52Z') +
    path('#6698e4', 'M20 6H44V14H20Z') + line('M25 26L22 30', 'white') +
    path(aqua, 'M32 40Q22 52 32 52Q42 52 32 40Z'),
  ),
  [ItemId.Wool]: svg(
    line('M35 51C45 65 53 45 60 55', ink, 6) + line('M35 51C45 65 53 45 60 55', '#f597b5') +
    '<circle cx="29" cy="31" r="24" fill="#ffa6c2"/>' +
    line('M7 22Q37 23 46 48M12 15Q43 17 51 40M21 9Q44 12 53 30M6 38Q12 30 22 25M11 47Q19 35 32 31M19 52Q27 42 39 38M29 55Q35 48 44 44') +
    line('M15 20L21 21M13 38L17 35', '#ffe6ea'),
  ),
  [ItemId.Bread]: svg(
    path('#d98e45', 'M8 30C4 14 18 10 32 10S60 14 56 30L53 33V52Q53 56 48 56H16Q11 56 11 52V33Z') +
    path('#f3c27a', 'M16 34H48V51H16Z') +
    line('M20 18L24 26M31 17L35 26M42 18L46 25', '#ffdfa3', 4),
  ),
  [ItemId.Cake]: svg(
    path('#f3c27a', 'M9 32H55V54Q55 58 51 58H13Q9 58 9 54Z') + line('M11 45H53', coral, 5) +
    path('#ffd1dc', 'M9 24Q9 20 14 20H50Q55 20 55 24V33Q50 40 45 33Q39 40 32 33Q25 40 19 33Q14 40 9 33Z') +
    path(coral, 'M32 7C24 7 24 20 32 20S40 7 32 7Z') + line('M32 8Q33 4 37 3', ink, 3),
  ),
  [ItemId.Biscuit]: svg(
    '<circle cx="32" cy="32" r="25" fill="#e9b266"/>' +
    dot(23, 22, 4, '#7a4a2a') + dot(41, 25, 4.5, '#7a4a2a') + dot(29, 39, 4.5, '#7a4a2a') + dot(43, 43, 3.5, '#7a4a2a') +
    dot(18, 36, 3, '#7a4a2a') + line('M16 22Q20 14 29 12', '#ffdfa3', 4),
  ),
  [ItemId.Bucket]: svg(
    line('M13 24C13 2 51 2 51 24', '#8d97ab', 5) +
    path('#c9d2e3', 'M9 22H55L49 56Q48 60 43 60H21Q16 60 15 56Z') +
    path('#8d97ab', 'M9 22Q9 14 32 14Q55 14 55 22Q55 30 32 30Q9 30 9 22Z') + line('M17 36L20 52', 'white', 4) +
    line('M14 46Q32 52 50 46', '#8d97ab'),
  ),
  [ItemId.FullBucket]: svg(
    line('M13 24C13 2 51 2 51 24', '#8d97ab', 5) +
    path('#c9d2e3', 'M9 22H55L49 56Q48 60 43 60H21Q16 60 15 56Z') +
    path('#4cc3f7', 'M9 22Q9 14 32 14Q55 14 55 22Q55 30 32 30Q9 30 9 22Z') + line('M19 21Q24 18 30 19', 'white', 3) +
    line('M14 46Q32 52 50 46', '#8d97ab') +
    path('#4cc3f7', 'M32 32C32 32 23 42 23 47C23 59 41 59 41 47C41 42 32 32 32 32Z') + shine(30, 46),
  ),
  [ItemId.Coin]: svg(
    `<circle cx="32" cy="32" r="26" fill="${gold}"/>` +
    '<circle cx="32" cy="32" r="18" fill="#ffdf7e" stroke="#c98a1c"/>' +
    path(gold, 'M32 20L36 28L45 29L38 35L40 44L32 39L24 44L26 35L19 29L28 28Z') + shine(17, 18),
  ),
  [ItemId.BubbleBlaster]: svg(
    path('#bda0ef', 'M12 30L34 23L41 40L26 44L23 57H9L14 43Q3 38 12 30Z') +
    path(aqua, 'M29 21L38 17L49 41L39 45Z') + dot(19, 35, 4, gold) +
    bubble(49, 12, 8) + bubble(55, 28, 5) + bubble(26, 11, 5),
  ),
  [ItemId.MagicWand]: svg(
    line('M10 54L40 24', ink, 13) + line('M10 54L40 24', '#bb92f3', 6) +
    path(gold, 'M41 4L47 15L60 17L51 27L53 40L41 34L29 40L31 27L22 17L35 15Z') +
    shine(40, 21) + path(aqua, 'M13 17L15 23L21 25L15 27L13 33L11 27L5 25L11 23Z') +
    dot(40, 51, 4, coral),
  ),
  [ItemId.WaterSquirter]: svg(
    path(coral, 'M12 30L25 33L19 55Q18 59 7 55Z') +
    path(aqua, 'M10 19H30Q35 19 35 26V33H10Q1 26 10 19Z') +
    line('M12 24H21', cream) +
    path(gold, 'M10 30H28L33 25H47V40H32L28 44H21L18 39H10Z') +
    path(coral, 'M43 24H50V41H43Z') + dot(26, 36, 3, ink) +
    line('M42 15L44 9M51 18L56 13M56 25L60 24', '#469cda', 5),
  ),
  [ItemId.Gem]: svg(
    path('#66c6fb', 'M5 25L17 10H47L59 25L32 56Z') +
    path('#abedfa', 'M5 25L17 10H47L59 25Z') +
    path('#539cea', 'M19 25L32 10L45 25L32 56Z') +
    path(aqua, 'M19 25L32 10L45 25Z') + shine(17, 19),
  ),
};

/** Shared artwork for existing speech pictures and signs. Generic symbols keep their own pictures. */
const symbolIcons = new Map<string, string>([
  ['🖐', controlIcons.hand],
  ['🎒', controlIcons.backpack],
  ['🔨', controlIcons.hammer],
  ['🛠️', controlIcons.hammer],
]);
for (const item of Object.values(ITEMS)) {
  // A sprout or splash in a speech picture can mean planting or watering.
  if (item.kind !== 'seed' && item.id !== ItemId.WaterSquirter) symbolIcons.set(item.icon, itemIcons[item.id]);
}

export function symbolIcon(symbol: string): string | undefined {
  return symbolIcons.get(symbol);
}
