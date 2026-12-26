import { FlagRow } from '../../../core/render/flags.ts';

export { CLOTH } from '../../../core/render/flags.ts';
/** Beside the range, further out than any target as the archer sees it, m. */
export const POLES = { side: 9.4, z: [-7, -16, -25, -34, -43], high: 3.4 } as const;
const COLORS = ['#f2542d', '#ffd21f'] as const;

/** The flags along both sides of the range. */
export class Flags extends FlagRow {
  constructor() {
    const places = POLES.z.flatMap((z) => [-1, 1].map((s) => ({ x: s * POLES.side, y: 0, z })));
    super(COLORS.map((color, i) => ({ color, at: places.filter((_, k) => (Math.floor(k / 2) + k) % 2 === i) })), POLES.high);
  }
}
