/** Cut glass around each prize. The numbers run from shadow to reflected light. */
const GLASS = [
  '1234555555554321',
  '2455433333332542',
  '3543222222222243',
  '4532221111112213',
  '4322211111111212',
  '5322111111111212',
  '5321111111111212',
  '5321111111111212',
  '4321111111111212',
  '4321111111111212',
  '4321111111112212',
  '4321111111122212',
  '3322111111223213',
  '2422223333322142',
  '1241111111111421',
  '0122222222222110',
];

const PALETTES = {
  honeyStar: ['#b95326', '#e27a24', '#ffa731', '#ffc347', '#ffe077', '#fff4af'],
  mintStar: ['#11787f', '#139c9f', '#27cfb1', '#54e8bf', '#89ffda', '#cdfff1'],
  berryStar: ['#ab3476', '#d24a91', '#f774b0', '#ff96c3', '#ffbdda', '#ffe2ec'],
  skyStar: ['#3955b6', '#467be0', '#529ff9', '#67c2ff', '#94e4ff', '#dbfaff'],
  lilacStar: ['#7243b8', '#9460da', '#b488fb', '#c7a3ff', '#e1c2ff', '#fae6ff'],
  peachStar: ['#c35254', '#ed7060', '#ff966d', '#ffb285', '#ffd3a3', '#fff1ce'],
  meadowStar: ['#258552', '#3cb063', '#83d94d', '#a6ed60', '#d5ff86', '#f7ffc6'],
  pearlStar: ['#737ac4', '#808fdb', '#b2d9f8', '#d3f5ff', '#ffdef4', '#fffbea'],
};
export type StarTile = keyof typeof PALETTES;
export const STAR_TILES = Object.keys(PALETTES) as StarTile[];
export const isStarTile = (name: string): name is StarTile => Object.hasOwn(PALETTES, name);

// Each 12×12 charm has its own enamel colours. Dots show the glass through it.
const CHARMS: Record<StarTile, { colours: Record<string, string>; rows: string[] }> = {
  honeyStar: {
    colours: { a: '#fff893', b: '#ffda31', c: '#f59319', r: '#ff5072', p: '#ffb6ce' },
    rows: [
      '.....ww.....',
      '....waaw....',
      'ww..wabw..ww',
      'wawwaabbwwaw',
      'wabaaaabbbbw',
      '0abbbprbbbc0',
      '.wabrwrrbb0.',
      '.wabbrrbbc0.',
      '.0cccccccc0.',
      '.wwaaaaaabw.',
      '.0abbbbbbc0.',
      '..00000000..',
    ],
  },
  mintStar: {
    colours: { a: '#c3fff4', b: '#60f5e3', c: '#00d4ca', d: '#009fb2' },
    rows: [
      '............',
      '..wwwwwwww..',
      '.wabcwwcbaw.',
      'wabcwaawcbaw',
      'wwwwwwwwwwww',
      '0bccwaabccd0',
      '.0bcwaabcd0.',
      '..0cbaabd0..',
      '...0cbbd0...',
      '....0bc0....',
      '.....00.....',
      '............',
    ],
  },
  berryStar: {
    colours: { a: '#ffd2e2', b: '#ff769c', c: '#ff396f', d: '#d41f68' },
    rows: [
      '............',
      '..www..www..',
      '.waaawwaabw.',
      'wawwbbaabbcw',
      'wawbbbcbbcc0',
      'wbbcccccccd0',
      '0bcccccccdd0',
      '.0bccccddd0.',
      '..0bccddd0..',
      '...0bddd0...',
      '....0bd0....',
      '.....00.....',
    ],
  },
  skyStar: {
    colours: { a: '#fffa9a', b: '#ffcf32', p: '#ffaccf', m: '#74fff1' },
    rows: [
      '.......ww...',
      '......waaw..',
      '......waaw..',
      '...wwwwaawww',
      '..wwwaaaaabw',
      '.wpwwaaaabb0',
      '.pww0baabb0.',
      'pwwm0aabbb0.',
      'wwm0abw0abb0',
      'wm.w00..000.',
      'm...........',
      '............',
    ],
  },
  lilacStar: {
    colours: { a: '#fff193', b: '#ffb5ed', c: '#ef71dd', d: '#9253d6' },
    rows: [
      '....w..w....',
      'www..00..www',
      'wabw....wbaw',
      'wabbw00wbbaw',
      'wbbcwaawcbbw',
      '0cccwaawccc0',
      '.0ddwaawdd0.',
      '.wbbwaawbbw.',
      'wbaac00caabw',
      'wabc0..0cbaw',
      '.0c0....0c0.',
      '..0......0..',
    ],
  },
  peachStar: {
    colours: { a: '#fff0d3', b: '#ffb998', g: '#ffce26', h: '#ed8531' },
    rows: [
      '....wwww....',
      '...wwaaaw...',
      '...waaaab...',
      '.ww0baab0ww.',
      'wwaahhhhwaaw',
      'waahwgghaaaw',
      '0abhggghabb0',
      '.0bbhhhhbb0.',
      '...waaaaw...',
      '...waaaab...',
      '...0bbbb0...',
      '....0000....',
    ],
  },
  meadowStar: {
    colours: { a: '#dfff79', b: '#78ec61', c: '#23cc77', d: '#009a66', g: '#ffda39' },
    rows: [
      '..www..www..',
      '.waab00baaw.',
      'waabb00baabw',
      'wabbc00cbbcw',
      '0bccbwwbccd0',
      '.000wggw000.',
      '.www0gg0www.',
      'wabbc00cbbcw',
      'waabc00cbcc0',
      '0bbc0..0ccd0',
      '.0cd0..0dd0.',
      '..00....00..',
    ],
  },
  pearlStar: {
    colours: { a: '#fff4d2', b: '#ffadd9', c: '#bc7adb', d: '#abebff' },
    rows: [
      '....wwww....',
      '..wwabbaww..',
      '.wabwbbwabw.',
      'wabaccccbabw',
      'wbacwwwwcabw',
      '0ccwwwaawcc0',
      '.0cwwaaadc0.',
      '..0waaddd0..',
      '.wwc0000cww.',
      'waabccccbaaw',
      '.0cbaaaabc0.',
      '...000000...',
    ],
  },
};

export function paintStarTile(name: StarTile, ctx: Pick<CanvasRenderingContext2D, 'fillRect' | 'fillStyle'>): void {
  const { colours, rows } = CHARMS[name];
  const palette: Record<string, string> = { ...colours, w: '#ffffff' };
  PALETTES[name].forEach((colour, i) => { palette[i] = colour; });
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const pixel = rows[y - 2]?.[x - 2];
      ctx.fillStyle = palette[pixel && pixel !== '.' ? pixel : GLASS[y][x]];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.fillStyle = '#ffffff';
  for (const [x, y] of [[2, 2], [13, 13]]) {
    ctx.fillRect(x - 1, y, 3, 1);
    ctx.fillRect(x, y - 1, 1, 3);
  }
}
