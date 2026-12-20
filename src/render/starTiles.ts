/** Placeholder 16×16 tiles shared by the atlas and the bag icons. */
const PALETTES = {
  honeyStar: ['#ffd474', '#a55226'],
  mintStar: ['#91e7c5', '#246b70'],
  berryStar: ['#f7bbd9', '#9a3e78'],
  skyStar: ['#a6d9ff', '#385896'],
  lilacStar: ['#dac6ff', '#694499'],
  peachStar: ['#ffbf9a', '#98543c'],
  meadowStar: ['#c7e68d', '#52743c'],
  pearlStar: ['#fff0ce', '#64738e'],
};
export type StarTile = keyof typeof PALETTES;
export const STAR_TILES = Object.keys(PALETTES) as StarTile[];
export const isStarTile = (name: string): name is StarTile => Object.hasOwn(PALETTES, name);

const STAR = [
  '.....#.....',
  '....###....',
  '....###....',
  '###########',
  '.#########.',
  '..#######..',
  '...#####...',
  '..###.###..',
  '..##...##..',
  '.##.....##.',
];

export function paintStarTile(name: StarTile, ctx: Pick<CanvasRenderingContext2D, 'fillRect' | 'fillStyle'>): void {
  const [base, edge] = PALETTES[name];
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = base;
  ctx.fillRect(1, 1, 14, 14);
  ctx.fillStyle = '#fff8de';
  ctx.fillRect(2, 2, 12, 1);
  ctx.fillStyle = edge;
  STAR.forEach((row, y) => [...row].forEach((pixel, x) => {
    if (pixel === '#') ctx.fillRect(x + 2, y + 3, 1, 1);
  }));
}
