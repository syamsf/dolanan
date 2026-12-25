import { SPOTS } from './lane.ts';

/** How far beside the front pin the ball should meet it, m, and up to where that is dead centre. */
const POCKET = { from: 0.035, to: 0.11 } as const;
/** From this much curve on, of the most a player can give, a strike is one with a curve. */
const CURVED = 0.4;

/** What to do better next time, or what was good. `met`: where the ball got to the pins, m from the middle; `curve`: -1 to 1. */
export function noteOn({ stood, left, fresh, met, curve }: {
  stood: readonly boolean[]; left: readonly boolean[]; fresh: boolean; met: number; curve: number;
}): string | null {
  const side = (off: number): string => (off < 0 ? 'Too far left' : 'Too far right');
  if (!left.some(Boolean)) return !fresh ? null : Math.abs(curve) >= CURVED ? 'Big curve' : 'Perfect line';
  if (fresh) {
    const off = Math.abs(met);
    return off < POCKET.from ? 'Dead centre' : off <= POCKET.to ? 'So close' : side(met);
  }
  if (stood.some((up, i) => up && !left[i])) return null;
  // Missed them all: which way from the nearest one.
  const off = SPOTS.filter((_, i) => stood[i]).map(({ x }) => met - x).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
  return side(off);
}
