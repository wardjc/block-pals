/** Placeholder 16×16 tiles for the dinosaur blocks: a flat colour, a rim and a few marks. The art chunk replaces them. */
const TILES = {
  amber: { base: '#f2a62a', rim: '#c07718', mark: '#ffe08a' },
  fossilStone: { base: '#b9ab94', rim: '#8a7d68', mark: '#f3ead6' },
  speckledShell: { base: '#efe3c8', rim: '#c7b492', mark: '#7a9bb0' },
  fernBlock: { base: '#3f9a55', rim: '#2b6e3c', mark: '#9be07a' },
};
export type DinoTile = keyof typeof TILES;
export const DINO_TILES = Object.keys(TILES) as DinoTile[];
export const isDinoTile = (name: string): name is DinoTile => Object.hasOwn(TILES, name);

export function paintDinoTile(name: DinoTile, ctx: Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect'>): void {
  const { base, rim, mark } = TILES[name];
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = base;
  ctx.fillRect(1, 1, 14, 14);
  ctx.fillStyle = mark;
  for (const [x, y] of [[3, 4], [10, 3], [7, 8], [4, 11], [11, 10]]) ctx.fillRect(x!, y!, 2, 2);
}
