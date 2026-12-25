import { createRng } from '../../core/rng.ts';

/**
 * The wind at each target. It rises and falls, always to the same side, by a formula of the time since a player's turn there
 * began: so everyone meets the same wind, and an arrow knows its own from the moment it left.
 */

/** From one lull to the end of the gust after it, s, and how strong that gust is, m/s. */
interface Spell { lull: number; rise: number; hold: number; fall: number; peak: number }
/** `side`: 1 = to the right, -1 = to the left. `calm`: the wind in a lull, m/s. */
export interface Air { side: 1 | -1; calm: number; spells: readonly Spell[] }

type Span = readonly [number, number];
/** By distance, m: the wind in a lull, and at the height of a gust, m/s. */
const WINDS: Record<number, { calm: Span; gust: Span }> = {
  15: { calm: [0, 0], gust: [0, 0] },
  25: { calm: [0, 1], gust: [2, 3] },
  30: { calm: [1, 1], gust: [2.7, 4] },
  40: { calm: [2, 2], gust: [4.6, 7] },
};
/** s. All of the longest together are less than 8, and nobody waits longer than that for a lull. */
const LASTS = { lull: [1.7, 2.5], rise: [1.3, 1.8], hold: [0.5, 1.9], fall: [1.3, 1.7] } as const;
/** After so many it begins again. */
const SPELLS = 10;

export function airOf(seed: number, targets: readonly { dist: number }[]): Air[] {
  const rng = createRng(seed ^ 0x3a1b);
  const from = ([a, b]: Span): number => a + (b - a) * rng();
  return targets.map(({ dist }) => {
    const { calm, gust } = WINDS[dist]!;
    return {
      side: rng() < 0.5 ? -1 : 1,
      calm: from(calm),
      spells: Array.from({ length: SPELLS }, () => ({ lull: from(LASTS.lull), rise: from(LASTS.rise), hold: from(LASTS.hold), fall: from(LASTS.fall), peak: from(gust) })),
    };
  });
}

const smooth = (k: number): number => k * k * (3 - 2 * k);
const long = (s: Spell): number => s.lull + s.rise + s.hold + s.fall;

/** The spell that `t` s into a player's turn is in, and how long it has lasted, s. */
function spellAt(spells: readonly Spell[], t: number): { now: Spell; sec: number } {
  let sec = Math.max(0, t) % spells.reduce((sum, s) => sum + long(s), 0);
  for (const now of spells) {
    if (sec < long(now)) return { now, sec };
    sec -= long(now);
  }
  return { now: spells[0]!, sec: 0 };
}

/** `t` s into a player's turn, m/s, + = to the right. */
export function windAt({ side, calm, spells }: Air, t: number): number {
  const { now, sec } = spellAt(spells, t);
  const [up, down] = [sec - now.lull, long(now) - sec];
  const k = up <= 0 ? 0 : smooth(Math.min(1, up / now.rise, down / now.fall));
  return side * (calm + (now.peak - calm) * k) + 0; // + 0: never -0
}

/** How strong the gust is that comes next or blows then, m/s. */
export const gustAt = ({ spells }: Air, t: number): number => spellAt(spells, t).now.peak;
