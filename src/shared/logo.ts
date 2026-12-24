/** The Dolanan logo: a paper pinwheel (kitiran), a blade for each of four players in the two teams' colours. The phone app draws the same one, in ic_launcher_foreground.xml. */

/** A blade pointing up from the pinwheel's middle, and the paper folded over along its edge. */
export const BLADE = 'M0 0V-178C92 -178 150 -120 132 -50C90 -62 42 -42 0 0Z';
export const FOLD = 'M0 0V-178C40 -140 52 -84 0 0Z';
/** The pin's radius, in the units of the paths. */
export const PIN = 30;

const ORANGE = { color: '#f2561d', fold: '#c23c0b' } as const;
const BLUE = { color: '#1c6ad6', fold: '#134fa3' } as const;
export const BLADES = [
  { turn: 0, ...ORANGE },
  { turn: 90, ...BLUE },
  { turn: 180, ...ORANGE },
  { turn: 270, ...BLUE },
] as const;
export const TILE = '#ffd21f';
export const TILE_PIN = '#ffffff';

/** The icon's tile in the same units: its side, and how round its corners are. */
export const TILE_SIZE = 512;
export const TILE_ROUND = 116;

const pinwheel = (pin: string): string =>
  BLADES.map((b) => `<g transform="rotate(${b.turn})"><path d="${BLADE}" fill="${b.color}"/><path d="${FOLD}" fill="${b.fold}"/></g>`).join('') +
  `<circle r="${PIN}" fill="${pin}"/>`;

export function iconSvg(): string {
  const h = TILE_SIZE / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-h} ${-h} ${TILE_SIZE} ${TILE_SIZE}"><rect x="${-h}" y="${-h}" width="${TILE_SIZE}" height="${TILE_SIZE}" rx="${TILE_ROUND}" fill="${TILE}"/>${pinwheel(TILE_PIN)}</svg>`;
}

/** The icon as a picture's address, for a page's tab. */
export const iconUrl = (): string => `data:image/svg+xml,${encodeURIComponent(iconSvg())}`;

/** The name with the pinwheel as its o, sized by the text around it. Give what holds it aria-label="Dolanan". */
export const wordmarkHtml = (): string =>
  `D<svg viewBox="-180 -180 360 360" style="width:.64em;height:.64em;margin:0 .03em -.05em" aria-hidden="true">${pinwheel(TILE)}</svg>lanan`;
